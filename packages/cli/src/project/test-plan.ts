import { glob, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { SessionOutputs } from 'luqu';
import type { Vitest } from 'vitest/node';
import { inferNeeds } from './infer-needs';

export function withCleanup<T>(run: () => Promise<T>, cleanup: () => Promise<void>): Promise<T> {
  return run().then(
    async (result) => {
      await cleanup();
      return result;
    },
    async (error: unknown) => {
      await cleanup().catch((cleanupError: unknown) => {
        throw new AggregateError([error, cleanupError], 'Execution and cleanup failed');
      });
      throw error;
    },
  );
}

const nodePatterns = [
  '**/{test,test-*,*.test,*-test,*_test}.{js,cjs,mjs,ts,cts,mts}',
  '**/test/**/*.{js,cjs,mjs,ts,cts,mts}',
];

async function nodeFiles(cwd: string, filters: readonly string[]) {
  const files = new Set<string>();
  for (const filter of filters.length ? filters : nodePatterns) {
    const path = resolve(cwd, filter);
    const info = await stat(path, { throwIfNoEntry: false });
    if (info?.isFile()) {
      files.add(path);
      continue;
    }
    const pattern = info?.isDirectory() ? nodePatterns.map((entry) => join(filter, entry)) : filter;
    for await (const file of glob(pattern, {
      cwd,
      exclude: ['**/node_modules/**', '**/.git/**'],
    })) {
      if ((await stat(resolve(cwd, file), { throwIfNoEntry: false }))?.isFile())
        files.add(resolve(cwd, file));
    }
  }
  return [...files].toSorted();
}

async function readPlan(files: readonly string[]) {
  if (files.length === 0) throw new Error('No test files found for Luqu dependency inference');
  const needs = new Set<string>();
  const changes = new Map<string, string>();
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    const result = inferNeeds(source, file);
    for (const name of result.needs) needs.add(name);
    if (result.code !== source) changes.set(file, result.code);
  }
  return { needs: [...needs], changes };
}

export async function planNodeTests(cwd: string, filters: readonly string[]) {
  const files = await nodeFiles(cwd, filters);
  const { needs, changes } = await readPlan(files);
  const dir = await mkdtemp(join(tmpdir(), 'luqu-test-'));
  const plan = join(dir, 'plan.json');
  const loader = join(dir, 'loader.mjs');
  const close = () => rm(dir, { recursive: true, force: true });
  await writeFile(plan, JSON.stringify(Object.fromEntries(changes)))
    .then(() => writeFile(loader, nodeLoader))
    .catch(async (error: unknown) => {
      await close().catch((cleanupError: unknown) => {
        throw new AggregateError([error, cleanupError], 'Test planning and cleanup failed');
      });
      throw error;
    });
  return { files, needs, preload: pathToFileURL(loader).href, close };
}

const nodeLoader = `
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const changes = JSON.parse(readFileSync(new URL('./plan.json', import.meta.url), 'utf8'));
registerHooks({
  load(url, context, next) {
    const result = next(url, context);
    if (!url.startsWith('file:')) return result;
    const file = fileURLToPath(url);
    if (!Object.hasOwn(changes, file)) return result;
    return { ...result, source: changes[file] };
  },
});
`;

export async function planVitest(cwd: string, filters: readonly string[]) {
  // Vitest is an optional peer, needed only when this runner is selected.
  const { createVitest } = await import('vitest/node');
  const config = { root: cwd, run: true, config: false } as const;
  const runner = await createVitest('test', config);
  const files = await withCleanup(
    () => runner.globTestSpecifications([...filters]),
    () => runner.close(),
  );
  const { needs, changes } = await readPlan([...new Set(files.map((spec) => spec.moduleId))]);
  return {
    needs,
    run: (outputs: SessionOutputs, outputRoot: string, signal: AbortSignal) =>
      runVitest(cwd, filters, { outputs, outputRoot, signal, changes }),
  };
}

export async function runVitest(
  cwd: string,
  filters: readonly string[],
  options: {
    readonly outputs: SessionOutputs;
    readonly outputRoot: string;
    readonly signal: AbortSignal;
    readonly changes?: ReadonlyMap<string, string>;
  },
): Promise<void> {
  const { outputs, outputRoot, signal, changes } = options;
  // Vitest is an optional peer, needed only when this runner is selected.
  const { createVitest } = await import('vitest/node');
  signal.throwIfAborted();
  const runner = await createVitest(
    'test',
    {
      root: cwd,
      run: true,
      config: false,
      provide: { luquOutputs: outputs },
      env: { LUQU_OUTPUT_ROOT: outputRoot, LUQU_OUTPUT_PROJECT: cwd },
    },
    changes
      ? {
          plugins: [
            {
              name: 'luqu:infer-needs',
              enforce: 'pre',
              transform: (_source, id) => changes.get(id),
            },
          ],
        }
      : undefined,
  );
  await executeVitest(runner, filters, signal);
}

async function executeVitest(
  runner: Vitest,
  filters: readonly string[],
  signal: AbortSignal,
): Promise<void> {
  let cancellation: Promise<void> | undefined;
  const cancel = () => {
    cancellation ??= runner.cancelCurrentRun('keyboard-input');
    void cancellation.catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });
  let failure: unknown;
  let failed = false;
  try {
    signal.throwIfAborted();
    const result = await runner.start([...filters]);
    if (signal.aborted) throw signal.reason;
    if (
      result.unhandledErrors.length ||
      result.testModules.some((module) => module.state() === 'failed')
    )
      throw new Error('Vitest test run failed');
  } catch (error) {
    failure = error;
    failed = true;
  }
  signal.removeEventListener('abort', cancel);
  for (const cleanup of [() => cancellation, () => runner.close()]) {
    try {
      await cleanup();
    } catch (error) {
      failure = failed
        ? new AggregateError([failure, error], 'Vitest execution and shutdown failed')
        : error;
      failed = true;
    }
  }
  if (failed) throw failure;
  signal.throwIfAborted();
}
