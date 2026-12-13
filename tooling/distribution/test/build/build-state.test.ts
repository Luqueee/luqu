import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { buildState } from '../../src/build/build-state';

const packages = ['left', 'right'].map((name) => ({
  name,
  path: name,
  dependencies: [],
  entries: [],
}));

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-build-'));
  const write = (file: string, text = '') => {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  for (const file of [
    'bun.lock',
    'patches/@grpc%2Fgrpc-js@1.14.3.patch',
    'package.json',
    'tsconfig.base.json',
    'tooling/policies/registry.json',
  ])
    write(file);
  for (const { path } of packages) {
    for (const file of [
      'package.json',
      'tsconfig.json',
      'src/index.ts',
      'dist/index.js',
      'dist/index.d.ts',
    ])
      write(`${path}/${file}`);
  }
  buildState(root, packages, true).finish();
  return { root, write };
}

it('reuses unchanged packages but re-bundles a changed source even if its length is unchanged', () => {
  const { root, write } = workspace();
  try {
    write('left/src/index.ts', 'export const value = 1;');
    buildState(root, packages, false).finish();
    write('left/src/index.ts', 'export const value = 2;');
    const changed = buildState(root, packages, false);
    expect(changed.rebuild).toBe(false);
    expect(packages.map((_, index) => changed.bundle(index))).toEqual([true, false]);
    changed.finish();
    const warm = buildState(root, packages, false);
    expect(packages.map((_, index) => warm.bundle(index))).toEqual([false, false]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it.each([
  'source removal',
  'missing declaration',
  'changed lockfile',
  'changed patch',
  'interrupted build',
])('discards incremental state on %s', (event) => {
  const { root, write } = workspace();
  try {
    if (event === 'source removal') rmSync(join(root, 'left/src/index.ts'));
    if (event === 'missing declaration') rmSync(join(root, 'right/dist/index.d.ts'));
    if (event === 'changed lockfile') write('bun.lock', 'new lock');
    if (event === 'changed patch') write('patches/@grpc%2Fgrpc-js@1.14.3.patch', 'new patch');
    if (event === 'interrupted build') buildState(root, packages, false);
    expect(buildState(root, packages, false).rebuild).toBe(true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
