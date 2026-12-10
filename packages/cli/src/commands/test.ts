import { spawn } from 'node:child_process';
import type { Bindings, Luqu, SessionOutputs } from 'luqu';
import { checkSources, generateSources } from './generate';
import { context } from './options';
import type { CommandOptions } from './options';
import { log, reportProgress, waitForKept } from '../report';
import { planNodeTests, planVitest } from '../project';

/** Runs `node --test` in `cwd`; each file reads the outputs of the resources from `LUQU_OUTPUTS`. */
export function runNodeTest(
  cwd: string,
  files: readonly string[],
  options: {
    readonly outputs: unknown;
    readonly signal: AbortSignal;
    readonly outputRoot: string;
    readonly preload?: string;
  },
): Promise<void> {
  const { outputs, signal, preload, outputRoot } = options;
  return new Promise((done, fail) => {
    const child = spawn(
      process.execPath,
      [...(preload ? ['--import', preload] : []), '--test', ...files],
      {
        cwd,
        signal,
        stdio: 'inherit',
        env: {
          ...process.env,
          LUQU_OUTPUTS: JSON.stringify(outputs),
          LUQU_OUTPUT_ROOT: outputRoot,
          LUQU_OUTPUT_PROJECT: cwd,
        },
      },
    );
    child.once('error', fail);
    child.once('close', (code) =>
      code === 0 ? done() : fail(new Error(`node --test failed with exit code ${code}`)),
    );
  });
}

function reportReady(outputs: SessionOutputs) {
  const ready = Object.entries(outputs).filter(([, values]) => Object.keys(values).length > 0);
  log.success(`Ready: ${ready.map(([name]) => name).join(', ') || 'no resources'}`);
}

async function inferred(
  luqu: Luqu<Bindings>,
  options: Parameters<typeof runLuqu>[1],
): Promise<void> {
  const { cwd, files, only, runner, signal, outputRoot } = options;
  const plan =
    runner === 'node:test' ? await planNodeTests(cwd, files) : await planVitest(cwd, files);
  try {
    log.start('Starting resources');
    const host = await luqu.host(only ?? plan.needs, { signal, onProgress: reportProgress });
    reportReady(host.outputs);
    try {
      if ('preload' in plan)
        await runNodeTest(cwd, plan.files, {
          outputs: host.outputs,
          signal,
          outputRoot,
          preload: plan.preload,
        });
      else await plan.run(host.outputs, outputRoot);
    } finally {
      await waitForKept(host, signal);
      await host.close();
    }
  } finally {
    if ('preload' in plan) await plan.close();
  }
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
  },
): Promise<void> {
  if (luqu.testing().inferNeeds) return inferred(luqu, options);
  log.start('Starting resources');
  const host = await luqu.host(options.only, {
    signal: options.signal,
    onProgress: reportProgress,
  });
  reportReady(host.outputs);
  try {
    if (options.runner === 'node:test')
      return await runNodeTest(options.cwd, options.files, {
        outputs: host.outputs,
        signal: options.signal,
        outputRoot: options.outputRoot,
      });
    // vitest is an optional peer: only a project that runs it needs it installed.
    const { startVitest } = await import('vitest/node');
    await startVitest([...options.files], {
      root: options.cwd,
      run: true,
      config: false,
      provide: { luquOutputs: host.outputs },
      env: { LUQU_OUTPUT_ROOT: options.outputRoot, LUQU_OUTPUT_PROJECT: options.cwd },
    });
  } finally {
    await waitForKept(host, options.signal);
    await host.close();
  }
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
      log.warn(
        `Using saved web evidence: ${unknown.join(', ')}. Live state and application/service changes were not verified.`,
      );
  }
  return runLuqu(project.luqu, {
    cwd: project.cwd,
    outputRoot: project.output ?? `${project.cwd}/.luqu`,
    runner: options.runner ?? 'vitest',
    files: options.files ?? [],
    only: options.only,
    signal: project.signal,
  });
}
