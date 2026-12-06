import { spawn } from 'node:child_process';
import type { Bindings, Luqu } from 'luqu';
import { log, reportProgress, waitForKept } from '../report';
import { context } from './options';
import type { CommandOptions } from './options';

/** Runs `node --test` in `cwd`; each file reads the outputs of the resources from `LUQU_OUTPUTS`. */
export function runNodeTest(
  cwd: string,
  files: readonly string[],
  outputs: unknown,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ['--test', ...files], {
      cwd,
      signal,
      stdio: 'inherit',
      env: { ...process.env, LUQU_OUTPUTS: JSON.stringify(outputs) },
    });
    child.once('error', fail);
    child.once('close', (code) =>
      code === 0 ? done() : fail(new Error(`node --test failed with exit code ${code}`)),
    );
  });
}

/**
 * Runs the tests of a `luqu` project: acquires every resource once, in this process, and hands
 * their outputs to the test processes, which attach with `Luqu.test`.
 */
export async function runLuqu(
  luqu: Luqu<Bindings>,
  options: {
    readonly cwd: string;
    readonly runner: string;
    readonly files: readonly string[];
    readonly only: readonly string[] | undefined;
    readonly signal: AbortSignal;
  },
): Promise<void> {
  log.start('Starting resources');
  const host = await luqu.host(options.only, {
    signal: options.signal,
    onProgress: reportProgress,
  });
  log.success(`Ready: ${Object.keys(host.outputs).join(', ') || 'no resources'}`);
  try {
    if (options.runner === 'node:test')
      return await runNodeTest(options.cwd, options.files, host.outputs, options.signal);
    // vitest is an optional peer: only a project that runs it needs it installed.
    const { startVitest } = await import('vitest/node');
    await startVitest([...options.files], {
      root: options.cwd,
      run: true,
      config: false,
      provide: { luquOutputs: host.outputs },
    });
  } finally {
    await waitForKept(host, options.signal);
    await host.close();
  }
}

/** Acquires the project's resources and runs its tests. */
export async function testProjects(options: CommandOptions = {}): Promise<void> {
  const { cwd, luqu, signal } = await context(options);
  return runLuqu(luqu, {
    cwd,
    runner: options.runner ?? 'vitest',
    files: options.files ?? [],
    only: options.only,
    signal,
  });
}
