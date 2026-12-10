import { glob, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { SessionOutputs } from 'luqu';
import { inferNeeds } from './infer-needs';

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
  try {
    await writeFile(plan, JSON.stringify(Object.fromEntries(changes)));
    await writeFile(loader, nodeLoader);
  } catch (error) {
    await close();
    throw error;
  }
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
  const { createVitest, startVitest } = await import('vitest/node');
  const config = { root: cwd, run: true, config: false } as const;
  const runner = await createVitest('test', config);
  const files = await runner.globTestSpecifications([...filters]).finally(() => runner.close());
  const { needs, changes } = await readPlan([...new Set(files.map((spec) => spec.moduleId))]);
  return {
    needs,
    async run(outputs: SessionOutputs, outputRoot: string) {
      await startVitest(
        [...filters],
        {
          ...config,
          provide: { luquOutputs: outputs },
          env: { LUQU_OUTPUT_ROOT: outputRoot, LUQU_OUTPUT_PROJECT: cwd },
        },
        {
          plugins: [
            {
              name: 'luqu:infer-needs',
              enforce: 'pre',
              transform: (_source, id) => changes.get(id),
            },
          ],
        },
      );
    },
  };
}
