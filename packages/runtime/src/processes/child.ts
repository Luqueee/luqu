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

export function spawnService(service: ProcessConfig): OwnedChild {
  const [command, ...args] = service.command;
  if (!command) throw new Error('Service command must contain an executable');
  const env = { ...process.env, ...service.env };
  const child = spawn(command, args, {
    cwd: service.cwd,
    env,
    stdio: ['ignore', 'pipe', service.observe?.output ? 'pipe' : 'inherit'],
    // Its own process group, so a launcher such as `npm run` is stopped together with its server.
    detached: grouped,
  });
  const stopped = new Promise<Error>((resolve) => {
    child.once('error', (error) => resolve(error));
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
      if (line.startsWith('LUQU_READY ')) resolve(line.slice('LUQU_READY '.length));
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
    }
    child.process.stdout?.destroy();
  });
}
