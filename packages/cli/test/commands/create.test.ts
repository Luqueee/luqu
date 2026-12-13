import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { main } from '../../src/commands/main';
import { createDemo } from '../../src/create';

it('rejects invalid create arguments before creating anything', async () => {
  for (const args of [['create'], ['create', 'other'], ['create', 'demo', 'extra']]) {
    await expect(main(args, new AbortController().signal)).rejects.toThrow('Usage: tinfra');
  }
});

it('never replaces an existing directory or symlink', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'tinfra-create-'));
  try {
    const target = join(parent, 'tinfra-demo');
    await mkdir(target);
    await writeFile(join(target, 'keep'), 'untouched');
    await expect(createDemo(parent, new AbortController().signal)).rejects.toThrow(
      'already exists; nothing was overwritten',
    );
    expect(await readFile(join(target, 'keep'), 'utf8')).toBe('untouched');
    await rm(target, { recursive: true });
    await symlink('missing', target);
    await expect(createDemo(parent, new AbortController().signal)).rejects.toThrow(
      'already exists; nothing was overwritten',
    );
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
