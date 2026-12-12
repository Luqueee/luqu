import { spawn } from 'node:child_process';
import type { Bindings, Luqu, SessionOutputs, StartOptions, Host } from '../../runtime/environment';
import { checkSources, context, generateSources } from '../generation';
import type { CommandOptions } from '../config/options';
import { planNodeTests, planVitest, runVitest, withCleanup } from './test-plan';

/** Runs `node --test` in `cwd`; each file reads the outputs of the resources from `LUQU_OUTPUTS`. */
export function runNodeTest(
  cwd: string,
  files: readonly string[],
  options: {
    readonly outputs: unknown;
    readonly signal: AbortSignal;
    readonly outputRoot: string;
    readonly preload?: string;
    readonly onOutput?: CommandOptions['onOutput'];
  },
): Promise<void> {
  const { outputs, signal, preload, outputRoot, onOutput } = options;
  return new Promise((done, fail) => {
    const child = spawn(
      process.execPath,
      [...(preload ? ['--import', preload] : []), '--test', ...files],
      {
        cwd,
        signal,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          LUQU_OUTPUTS: JSON.stringify(outputs),
          LUQU_OUTPUT_ROOT: outputRoot,
          LUQU_OUTPUT_PROJECT: cwd,
        },
      },
    );
    child.stdout.on('data', (chunk: Buffer) => onOutput?.('stdout', chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => onOutput?.('stderr', chunk.toString()));
    let error: Error | undefined;
    child.once('error', (cause) => {
      error = cause;
    });
    child.once('close', (code) =>
      error
        ? fail(error)
        : code === 0
          ? done()
          : fail(new Error(`node --test failed with exit code ${code}`)),
    );
  });
}

async function acquireHost(
  luqu: Luqu<Bindings>,
  names: readonly string[] | undefined,
  signal: AbortSignal,
  onProgress?: StartOptions['onProgress'],
) {
  signal.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  try {
    return await luqu.host(names, {
      signal: controller.signal,
      ...(onProgress ? { onProgress } : {}),
    });
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

async function inferred(
  luqu: Luqu<Bindings>,
  options: Parameters<typeof runLuqu>[1],
): Promise<void> {
  const { cwd, files, only, runner, signal, outputRoot } = options;
  const plan =
    runner === 'node:test' ? await planNodeTests(cwd, files) : await planVitest(cwd, files);
  await withCleanup(
    async () => {
      options.onStart?.();
      const host = await acquireHost(luqu, only ?? plan.needs, signal, options.onProgress);
      await withCleanup(
        async () => {
          options.onReady?.(host.outputs);
          if ('preload' in plan)
            await runNodeTest(cwd, plan.files, {
              outputs: host.outputs,
              signal,
              outputRoot,
              preload: plan.preload,
              ...(options.onOutput ? { onOutput: options.onOutput } : {}),
            });
          else await plan.run(host.outputs, outputRoot, signal, options.onOutput);
        },
        async () => {
          await withCleanup(
            () => options.onWaitForKept?.(host, signal) ?? Promise.resolve(),
            () => host.close(),
          );
        },
      );
    },
    async () => {
      if ('preload' in plan) await plan.close();
    },
  );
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
    readonly outputRoot: string;
    readonly onProgress?: StartOptions['onProgress'];
    readonly onStart?: () => void;
    readonly onReady?: (outputs: SessionOutputs) => void;
    readonly onWaitForKept?: (host: Pick<Host, 'kept'>, signal: AbortSignal) => Promise<void>;
    readonly onOutput?: CommandOptions['onOutput'];
  },
): Promise<void> {
  if (luqu.testing().inferNeeds) return inferred(luqu, options);
  options.onStart?.();
  const host = await acquireHost(luqu, options.only, options.signal, options.onProgress);
  await withCleanup(
    async () => {
      options.onReady?.(host.outputs);
      if (options.runner === 'node:test')
        return await runNodeTest(options.cwd, options.files, {
          outputs: host.outputs,
          signal: options.signal,
          outputRoot: options.outputRoot,
          ...(options.onOutput ? { onOutput: options.onOutput } : {}),
        });
      await runVitest(options.cwd, options.files, {
        outputs: host.outputs,
        outputRoot: options.outputRoot,
        signal: options.signal,
        ...(options.onOutput ? { onOutput: options.onOutput } : {}),
      });
    },
    async () => {
      await withCleanup(
        () => options.onWaitForKept?.(host, options.signal) ?? Promise.resolve(),
        () => host.close(),
      );
    },
  );
}

/** Acquires the project's resources and runs its tests. */
export async function testProjects(options: CommandOptions = {}): Promise<void> {
  const project = await context(options);
  if (options.generate) {
    await generateSources(project, options);
  } else {
    const checked = await checkSources(project, options);
    const stale = checked.flatMap(({ stale: files }) => files);
    if (stale.length)
      throw new Error(
        `Generated files are missing or out of date: ${stale.join(', ')}. Run luqu generate.`,
      );
    const unknown = checked.flatMap(({ unknown: files = [] }) => files);
    if (unknown.length)
      options.onWarning?.(
        `Using saved web evidence: ${unknown.join(', ')}. Live state and application/service changes were not verified.`,
      );
  }
  return runLuqu(project.luqu, {
    ...options,
    cwd: project.cwd,
    outputRoot: project.output ?? `${project.cwd}/.luqu`,
    runner: options.runner ?? 'vitest',
    files: options.files ?? [],
    only: options.only,
    signal: project.signal,
  });
}
