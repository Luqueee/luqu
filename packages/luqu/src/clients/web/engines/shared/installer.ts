import { spawn, type ChildProcess } from 'node:child_process';
import { Effect } from 'effect';

export interface InstallerCommand {
  readonly entry: string;
  readonly args: readonly string[];
  readonly env?: NodeJS.ProcessEnv;
}

const grouped = process.platform !== 'win32';
// The job terminates any extractor subprocesses when Windows closes the installer guard.
const windowsGuard = `
import { spawn } from 'node:child_process';
const [module, entry, ...args] = process.argv.slice(1);
const { WindowsJob, retainCurrentProcessJobUntilExit } = await import(module);
retainCurrentProcessJobUntilExit(WindowsJob.create());
const child = spawn(process.execPath, [entry, ...args], { stdio: 'ignore' });
child.once('error', () => { process.exitCode = 1; });
child.once('exit', (code) => { process.exitCode = code ?? 1; });
`;

type Installer = {
  readonly child: ChildProcess;
  readonly result: Promise<Error | undefined>;
};

function start({ entry, args, env }: InstallerCommand, stage: string): Installer {
  const command = grouped
    ? [entry, ...args]
    : [
        '--input-type=module',
        '-e',
        windowsGuard,
        import.meta.resolve('@openclaw/proc-safe/windows-job'),
        entry,
        ...args,
      ];
  const child = spawn(process.execPath, command, {
    detached: grouped,
    env: {
      ...(env ?? process.env),
      NODE_OPTIONS: undefined,
      TMPDIR: stage,
      TEMP: stage,
      TMP: stage,
    },
    stdio: 'ignore',
    windowsHide: true,
  });
  const result = new Promise<Error | undefined>((resolve) => {
    let failure: Error | undefined;
    child.once('error', (error) => {
      failure = error;
    });
    child.once('close', (code, signal) => {
      resolve(
        failure ??
          (code === 0 ? undefined : new Error(`Browser installer exited (${signal ?? code})`)),
      );
    });
  });
  return { child, result };
}

function killInstaller(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (grouped) process.kill(-child.pid, 'SIGKILL');
    else child.kill('SIGKILL');
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) throw error;
  }
}

function stop({ child, result }: Installer) {
  return Effect.promise(async () => {
    killInstaller(child);
    await result;
  });
}

export function installBrowser(command: InstallerCommand, stage: string) {
  return Effect.scoped(
    Effect.gen(function* () {
      const installer = yield* Effect.acquireRelease(
        Effect.try({ try: () => start(command, stage), catch: (error) => error }),
        stop,
      );
      const failure = yield* Effect.promise(() => installer.result);
      if (failure) yield* Effect.fail(failure);
    }),
  );
}
