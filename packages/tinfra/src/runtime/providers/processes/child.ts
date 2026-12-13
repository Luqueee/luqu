import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Effect } from 'effect';
import type { ProcessConfig } from './model';

export interface OwnedChild {
  readonly process: ChildProcess;
  readonly marker: Promise<string>;
  readonly stopped: Promise<Error>;
  readonly closed: Promise<void>;
}

const grouped = process.platform !== 'win32';

// Keep the app in the guard's process group. The IPC channel disappears even if the owner is killed.
const serviceGuard = `
const { spawn } = require('node:child_process');
let running = false;
let stopping = false;
process.once('disconnect', () => process.kill(-process.pid, 'SIGKILL'));
process.on('SIGTERM', () => {
  stopping = true;
  if (!running) process.exit(0);
});
process.once('message', ({ command, args, env }) => {
  running = true;
  const child = spawn(command, args, { env, stdio: ['ignore', 'inherit', 'inherit'] });
  const done = (message) => {
    running = false;
    if (stopping) process.exit(0);
    if (process.connected) process.send(message);
  };
  child.once('error', (error) => done({ message: error.message, code: error.code }));
  child.once('exit', (code, signal) =>
    done({ message: 'Service exited (code ' + code + ', signal ' + signal + ')' }));
});
`;

// The guard owns a kill-on-close Windows Job so descendants cannot outlive it.
const windowsGuard = `
process.once('disconnect', () => process.exit(1));
process.once('message', async ({ command, args, env, jobModule, spawnModule }) => {
  try {
    const { WindowsJob, retainCurrentProcessJobUntilExit } = await import(jobModule);
    const { spawn } = require(require('node:url').fileURLToPath(spawnModule));
    retainCurrentProcessJobUntilExit(WindowsJob.create());
    const child = spawn(command, args, { env, stdio: ['ignore', 'inherit', 'inherit'] });
    const report = (message) => { if (process.connected) process.send(message); };
    child.once('error', (error) => report({ message: error.message, code: error.code }));
    child.once('exit', (code, signal) =>
      report({ message: 'Service exited (code ' + code + ', signal ' + signal + ')' }));
  } catch (error) {
    if (process.connected) process.send({ message: error.message, code: error.code });
  }
});
`;

function launch(command: string, args: readonly string[], service: ProcessConfig) {
  const env = { ...process.env, ...service.env };
  const stderr = service.observe?.output ? 'pipe' : 'inherit';
  const modules = grouped
    ? {}
    : {
        jobModule: import.meta.resolve('@openclaw/proc-safe/windows-job'),
        spawnModule: import.meta.resolve('cross-spawn'),
      };
  const owner = spawn(process.execPath, ['-e', grouped ? serviceGuard : windowsGuard], {
    cwd: service.cwd,
    env: { ...process.env, NODE_OPTIONS: undefined },
    detached: grouped,
    stdio: ['ignore', 'pipe', stderr, 'ipc'],
  });
  owner.send({ command, args, env, ...modules }, (error) => {
    if (error) owner.emit('error', error);
  });
  return owner;
}

function serviceError(report: unknown): Error | undefined {
  if (typeof report !== 'object' || report === null || !('message' in report)) return undefined;
  if (typeof report.message !== 'string') return undefined;
  const error = new Error(report.message);
  return 'code' in report && typeof report.code === 'string'
    ? Object.assign(error, { code: report.code })
    : error;
}

export function spawnService(service: ProcessConfig): OwnedChild {
  const [command, ...args] = service.command;
  if (!command) throw new Error('Service command must contain an executable');
  const child = launch(command, args, service);
  const stopped = new Promise<Error>((resolve) => {
    child.once('error', (error) => resolve(error));
    child.on('message', (message) => {
      const error = serviceError(message);
      if (error) resolve(error);
    });
    child.once('exit', (code, signal) =>
      resolve(new Error(`Service exited (code ${code}, signal ${signal})`)),
    );
  });
  const closed = new Promise<void>((resolve) => child.once('close', () => resolve()));
  const marker = new Promise<string>((resolve) => {
    const { stdout } = child;
    if (!stdout) return;
    createInterface({ input: stdout }).on('line', (line) => {
      service.observe?.output?.(line);
      if (line.startsWith('TINFRA_READY ')) resolve(line.slice('TINFRA_READY '.length));
    });
  });
  const output = service.observe?.output;
  const { stderr } = child;
  if (output && stderr) createInterface({ input: stderr }).on('line', output);
  return { process: child, marker, stopped, closed };
}

function missing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ESRCH';
}

function sendSignal(child: OwnedChild, signal: 'SIGTERM' | 'SIGKILL'): void {
  const { pid } = child.process;
  try {
    if (grouped && pid !== undefined) process.kill(-pid, signal);
    else child.process.kill(signal);
  } catch (error) {
    if (!missing(error))
      throw new Error(`Failed to send ${signal} to service ${pid}`, { cause: error });
  }
}

function exited(child: OwnedChild): boolean {
  return child.process.exitCode !== null || child.process.signalCode !== null;
}

/** Whether the process, or anything left in its group, is still running. */
function running(child: OwnedChild): boolean {
  const { pid } = child.process;
  if (!exited(child) || !grouped || pid === undefined) return !exited(child);
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    if (missing(error)) return false;
    throw error;
  }
}

function gone(child: OwnedChild) {
  return Effect.promise(async () => {
    for (let waited = 0; waited < 1000; waited += 20) {
      if (!running(child)) return true;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return !running(child);
  });
}

/**
 * Stops the process and its group: `SIGTERM`, then `SIGKILL` for what is left. It also closes the
 * output pipe, which a descendant that left the group would keep open, and with it this process.
 */
export function stopService(child: OwnedChild) {
  return Effect.gen(function* () {
    if (child.process.pid === undefined) {
      yield* Effect.promise(() => child.closed);
      return;
    }
    if (running(child)) {
      yield* Effect.try({ try: () => sendSignal(child, 'SIGTERM'), catch: (error) => error });
      if (!(yield* gone(child))) {
        yield* Effect.try({ try: () => sendSignal(child, 'SIGKILL'), catch: (error) => error });
        if (!(yield* gone(child)))
          yield* Effect.fail(new Error(`Service ${child.process.pid} did not exit after SIGKILL`));
      }
      if (!grouped) yield* Effect.promise(() => child.closed);
    }
    child.process.stdout?.destroy();
  });
}
