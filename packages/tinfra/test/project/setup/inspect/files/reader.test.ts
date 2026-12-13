import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openProject } from '../../../../../src/project/setup/inspect/files';
import { project } from './project';

describe('openProject', () => {
  it('lists files sorted, leaves out dependency directories and reads only listed paths', async () => {
    const dir = await project({
      'b.txt': 'b',
      'a/z.txt': 'z',
      'node_modules/x/index.js': 'x',
      '.git/config': 'g',
    });
    const files = await openProject(dir);
    expect(files.paths).toEqual(['a/z.txt', 'b.txt']);
    expect(await files.read('a/z.txt')).toBe('z');
    expect(await files.read('node_modules/x/index.js')).toBeUndefined();
    expect(await files.read('../outside')).toBeUndefined();
    expect(files.skipped()).toEqual([
      'excluded directory: .git',
      'excluded directory: node_modules',
    ]);
  });
});

describe('installed package manifests', () => {
  it('reads only explicitly requested installed manifests, including in-root package links', async () => {
    const dir = await project({
      'node_modules/.store/pkg/package.json': '{"name":"@scope/pkg","version":"1.0.0"}',
      'node_modules/.store/pkg/secret.txt': 'secret',
    });
    await mkdir(join(dir, 'node_modules/@scope'), { recursive: true });
    await symlink('../.store/pkg', join(dir, 'node_modules/@scope/pkg'));
    const files = await openProject(dir);
    expect(await files.readInstalledManifest('@scope/pkg')).toBe(
      '{"name":"@scope/pkg","version":"1.0.0"}',
    );
    expect(await files.read('node_modules/.store/pkg/secret.txt')).toBeUndefined();
    expect(await files.readInstalledManifest('../secret')).toBeUndefined();
    expect(await files.readInstalledManifest('@scope/../../secret')).toBeUndefined();
    expect(files.paths).toEqual([]);
  });

  it('reports unavailable, escaping, oversized, too-deep and over-budget manifests', async () => {
    const outside = await project({ 'package.json': '{"name":"leak"}' });
    const dir = await project({
      'package.json': '{}',
      'node_modules/large/package.json': '{"name":"large"}' + ' '.repeat(100),
    });
    await symlink(outside, join(dir, 'node_modules/leak'));
    const files = await openProject(dir, { maxBytes: 32 });
    expect(await files.readInstalledManifest('leak')).toBeUndefined();
    expect(await files.readInstalledManifest('missing')).toBeUndefined();
    expect(await files.readInstalledManifest('large')).toBeUndefined();
    expect(files.skipped()).toContain('link leaves the project: node_modules/leak/package.json');
    expect(files.skipped()).toContain(
      'unavailable installed package manifest: node_modules/missing/package.json',
    );
    expect(files.skipped()).toContain(
      'read only the first 32 bytes: node_modules/large/package.json',
    );
    const shallow = await openProject(dir, { maxDepth: 1 });
    expect(await shallow.readInstalledManifest('large')).toBeUndefined();
    expect(shallow.skipped()).toContain('deeper than 1 levels: node_modules/large/package.json');
    const full = await openProject(dir, { maxFiles: 1 });
    expect(await full.readInstalledManifest('large')).toBeUndefined();
    expect(full.skipped()).toContain('more than 1 files: node_modules/large/package.json');
  });
});

describe('openProject limits', () => {
  it('does not follow a link that leaves the root, and says so; a link inside is a file', async () => {
    const outside = await project({ 'secret.txt': 'secret' });
    const dir = await project({ 'real.txt': 'real' });
    await symlink(join(outside, 'secret.txt'), join(dir, 'leak.txt'));
    await symlink(outside, join(dir, 'leakdir'));
    await symlink(join(dir, 'real.txt'), join(dir, 'alias.txt'));
    const files = await openProject(dir);
    expect(files.paths).toEqual(['alias.txt', 'real.txt']);
    expect(files.skipped()).toEqual([
      'link leaves the project: leak.txt',
      'link leaves the project: leakdir',
    ]);
  });

  it('lists the top of the project before a big subtree can use up the file limit', async () => {
    const dir = await project({ 'package.json': '{}', Dockerfile: '' });
    for (let index = 0; index < 5; index += 1) await writeFile(join(dir, `a-${index}.txt`), '');
    await mkdir(join(dir, 'app'));
    for (let index = 0; index < 20; index += 1)
      await writeFile(join(dir, 'app', `f${index}.txt`), '');
    const files = await openProject(dir, { maxFiles: 9 });
    expect(files.paths).toContain('package.json');
    expect(files.paths).toContain('Dockerfile');
    expect(files.paths.filter((path) => path.startsWith('app/'))).toHaveLength(2);
  });

  it('cuts a big file at the bound and reports it', async () => {
    const dir = await project({ 'big.txt': 'x'.repeat(100) });
    const files = await openProject(dir, { maxBytes: 10 });
    expect(await files.read('big.txt')).toBe('x'.repeat(10));
    expect(files.skipped()).toEqual(['read only the first 10 bytes: big.txt']);
  });

  it('stops at the file and depth limits and reports what it left', async () => {
    const dir = await project({ '1.txt': '', '2.txt': '', '3.txt': '' });
    await mkdir(join(dir, 'a/b/c'), { recursive: true });
    await writeFile(join(dir, 'a/b/c/deep.txt'), '');
    const few = await openProject(dir, { maxFiles: 2 });
    expect(few.paths).toHaveLength(2);
    expect(few.skipped()).toEqual(['more than 2 files: the rest is not listed']);
    const shallow = await openProject(dir, { maxDepth: 1 });
    expect(shallow.paths).not.toContain('a/b/c/deep.txt');
    expect(shallow.skipped()).toEqual(['deeper than 1 levels: a/b']);
  });
});
