import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { sha256, treeDigest } from '../../../../src/sources/core/fingerprint';

it('hashes stable filtered trees and rejects symlinks except in ignored directories', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tinfra-tree-'));
  try {
    await writeFile(join(root, 'a.ts'), 'one');
    await writeFile(join(root, 'ignore.txt'), 'one');
    await mkdir(join(root, '.git'));
    await symlink('missing', join(root, '.git', 'link'));
    const options = { sourceFilter: /\.ts$/ };
    const first = await treeDigest(root, options);
    expect(await treeDigest(root, options)).toBe(first);
    await writeFile(join(root, 'ignore.txt'), 'two');
    expect(await treeDigest(root, options)).toBe(first);
    await writeFile(join(root, 'a.ts'), 'two');
    expect(await treeDigest(root, options)).not.toBe(first);
    const inspected: string[] = [];
    await treeDigest(root, {
      ...options,
      inspectSource: (name, text) => inspected.push(`${name}:${text}`),
    });
    expect(inspected).toEqual(['a.ts:two']);
    await expect(
      treeDigest(root, {
        ...options,
        inspectSource: () => {
          throw new Error('unsafe');
        },
      }),
    ).rejects.toThrow('unsafe');
    await expect(treeDigest(root)).rejects.toThrow('Symbolic link');
    await symlink('missing', join(root, 'link'));
    await expect(treeDigest(root, options)).rejects.toThrow('Symbolic link');
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
