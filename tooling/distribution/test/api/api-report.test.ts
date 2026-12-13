import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { apiDrift, apiReports } from '../../src/api/api-report';

const roots: string[] = [];
function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-api-'));
  roots.push(root);
  function put(path: string, value: string): void {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, value);
  }
  put('package.json', JSON.stringify({ workspaces: ['packages/example'] }));
  put(
    'packages/example/package.json',
    JSON.stringify({
      name: 'example',
      exports: { '.': { types: './dist/index.d.ts' }, './extra': { types: './dist/extra.d.ts' } },
    }),
  );
  put('packages/example/dist/index.d.ts', "export type { Value } from './value.js';\n");
  put('packages/example/dist/value.d.ts', 'export interface Value { value: string }\n');
  put('packages/example/dist/extra.d.ts', 'export declare const extra: number;\n');
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('reports each public entry and detects declaration drift without changing baselines', () => {
  const root = fixture();
  const reports = apiReports(root);
  expect(reports.map((report) => report.baseline)).toEqual([
    'packages/example/etc/index.api.md',
    'packages/example/etc/extra.api.md',
  ]);
  expect(reports[0]?.content).toContain('export interface Value { value: string }');
  expect(apiDrift(root, reports)).toHaveLength(2);
  for (const report of reports) {
    const path = join(root, report.baseline);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, report.content);
  }
  expect(apiDrift(root, apiReports(root))).toEqual([]);
  writeFileSync(
    join(root, 'packages/example/dist/value.d.ts'),
    'export interface Value { value: number }\n',
  );
  expect(apiDrift(root, apiReports(root))).toEqual([
    'API report drift: packages/example/etc/index.api.md',
  ]);
});

it('distinguishes renamed declarations from unrelated properties with the same spelling', () => {
  const root = fixture();
  const dist = join(root, 'packages/example/dist');
  writeFileSync(
    join(dist, 'index.d.ts'),
    "export type { Value as ProjectValue, Result } from './value.js';",
  );
  writeFileSync(
    join(dist, 'value.d.ts'),
    'export interface Value { value: string }\nexport type Result = { Value: Value };',
  );
  const content = apiReports(root)[0]?.content;
  expect(content).toContain('export interface ProjectValue { value: string }');
  expect(content).toContain('export type Result = { Value: ProjectValue };');
});

it('rejects missing declarations and obsolete reports', () => {
  const root = fixture();
  const reports = apiReports(root);
  const stale = join(root, 'packages/example/etc/removed.api.md');
  mkdirSync(dirname(stale), { recursive: true });
  writeFileSync(stale, 'old');
  expect(apiDrift(root, reports)).toContain(
    'Obsolete API baseline: packages/example/etc/removed.api.md',
  );
  rmSync(join(root, 'packages/example/dist/value.d.ts'));
  expect(() => apiReports(root)).toThrow();
});

it('accepts the executable-only CLI and rejects stale library reports for it', () => {
  const root = fixture();
  const cli = join(root, 'packages/cli');
  mkdirSync(join(cli, 'etc'), { recursive: true });
  const put = (manifest: object) =>
    writeFileSync(join(cli, 'package.json'), JSON.stringify(manifest));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ workspaces: ['packages/cli'] }));
  put({ name: '@tinfra/cli', exports: {} });
  expect(() => apiReports(root)).toThrow('No public exports');
  put({ name: '@tinfra/cli', exports: {}, bin: { 'tinfra-cli': './dist/commands/bin.js' } });
  expect(apiReports(root)).toEqual([]);
  writeFileSync(join(cli, 'etc/index.api.md'), 'retired');
  expect(apiDrift(root, [])).toEqual(['Obsolete API baseline: packages/cli/etc/index.api.md']);
});
it('fences declarations that contain code blocks with a longer fence', () => {
  const root = fixture();
  writeFileSync(
    join(root, 'packages/example/dist/extra.d.ts'),
    '/**\n * ```ts\n * extra();\n * ```\n */\nexport declare const extra: number;\n',
  );
  const content = apiReports(root)[1]?.content ?? '';
  expect(content).toContain('````text\n/**');
  expect(content).toContain('export declare const extra: number;\n````');
});

it('lists referenced declarations and leaves out helpers no export reaches', () => {
  const root = fixture();
  const dist = join(root, 'packages/example/dist');
  writeFileSync(
    join(dist, 'index.d.ts'),
    "export { make } from './make.js';\nexport { x } from 'other';\n",
  );
  writeFileSync(
    join(dist, 'make.d.ts'),
    "import type { Hidden } from './hidden.js';\nexport declare function make(): Hidden;\nexport declare function secret(): void;\n",
  );
  writeFileSync(
    join(dist, 'hidden.d.ts'),
    'export interface Hidden { a: string }\nexport interface Unused { b: string }\n',
  );
  const other = join(root, 'packages/example/node_modules/other');
  mkdirSync(other, { recursive: true });
  writeFileSync(
    join(other, 'package.json'),
    JSON.stringify({ name: 'other', types: 'index.d.ts' }),
  );
  writeFileSync(join(other, 'index.d.ts'), 'export declare const x: number;\n');
  const content = apiReports(root)[0]?.content ?? '';
  expect(content).toContain('export declare function make(): Hidden;');
  expect(content).toContain("export { x } from 'other';");
  expect(content).toContain('## Referenced, not exported');
  expect(content).toContain('export interface Hidden { a: string }');
  expect(content).not.toContain('secret');
  expect(content).not.toContain('Unused');
});
