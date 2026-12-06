import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openProject } from '../../../src/inspect/files';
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
  });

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
