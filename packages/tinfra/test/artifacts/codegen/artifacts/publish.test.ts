import { mkdirSync, symlinkSync } from 'node:fs';
import {
  lstat,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { retainEntryForPublication } from '@openclaw/fs-safe/advanced';
import type * as FsSafe from '@openclaw/fs-safe/advanced';
import {
  checkArtifacts,
  writeArtifacts,
  writeNewArtifacts,
} from '../../../../src/artifacts/artifacts';

vi.mock('@openclaw/fs-safe/advanced', async (importOriginal) => {
  const original = await importOriginal<typeof FsSafe>();
  return { ...original, retainEntryForPublication: vi.fn(original.retainEntryForPublication) };
});

const plan = {
  files: { 'nested/file.ts': 'content\n' },
  generator: 'test-1',
  dependencies: {},
  sources: [],
};
const roots: string[] = [];
async function parent() {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'tinfra-publication-'));
  roots.push(root);
  return root;
}
afterEach(async () => {
  vi.mocked(retainEntryForPublication).mockRestore();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

it('publishes a complete set and checks without mutation', async () => {
  const root = await parent();
  const destination = join(root, 'output');
  await writeNewArtifacts(plan, destination);
  expect(await checkArtifacts(plan, destination)).toEqual([]);
  const manifest = await readFile(join(destination, 'tinfra-manifest.json'), 'utf8');
  await writeFile(join(destination, 'nested/file.ts'), 'edited');
  expect(await checkArtifacts(plan, destination)).toEqual(['nested/file.ts']);
  await expect(writeArtifacts(plan, destination)).rejects.toThrow('modified');
  expect(await readFile(join(destination, 'tinfra-manifest.json'), 'utf8')).toBe(manifest);
  expect(await readFile(join(destination, 'nested/file.ts'), 'utf8')).toBe('edited');
});

it('rejects existing empty and populated destinations while retaining legacy writes', async () => {
  const root = await parent();
  const destination = join(root, 'output');
  await mkdir(destination);
  await expect(writeNewArtifacts(plan, destination)).rejects.toThrow('already exists');
  expect(await readdir(destination)).toEqual([]);
  await writeArtifacts(plan, destination);
  await expect(writeNewArtifacts(plan, destination)).rejects.toThrow('already exists');
  expect(await checkArtifacts(plan, destination)).toEqual([]);
});

it('rejects a destination created after staging, even an empty directory', async () => {
  const root = await parent();
  const destination = join(root, 'output');
  const original = vi.mocked(retainEntryForPublication).getMockImplementation();
  if (!original) throw new Error('Missing publication implementation');
  vi.mocked(retainEntryForPublication).mockImplementationOnce((options) => {
    const publication = original(options);
    return {
      receipt: publication.receipt,
      publish: () => {
        mkdirSync(destination);
        return publication.publish();
      },
      dispose: () => publication.dispose(),
      [Symbol.dispose]: () => publication[Symbol.dispose](),
    };
  });
  await expect(writeNewArtifacts(plan, destination)).rejects.toThrow();
  expect(await readdir(destination)).toEqual([]);
});

it('allows exactly one of two concurrent publishers to create the destination', async () => {
  const root = await parent();
  const destination = join(root, 'output');
  const results = await Promise.allSettled([
    writeNewArtifacts(plan, destination),
    writeNewArtifacts(plan, destination),
  ]);
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
  expect(await checkArtifacts(plan, destination)).toEqual([]);
});

it('preserves a symlink created after staging', async () => {
  const root = await parent();
  const destination = join(root, 'output');
  const target = join(root, 'target');
  await mkdir(target);
  const original = vi.mocked(retainEntryForPublication).getMockImplementation();
  if (!original) throw new Error('Missing publication implementation');
  vi.mocked(retainEntryForPublication).mockImplementationOnce((options) => {
    const publication = original(options);
    return {
      receipt: publication.receipt,
      publish: () => {
        symlinkSync(target, destination, 'dir');
        return publication.publish();
      },
      dispose: () => publication.dispose(),
      [Symbol.dispose]: () => publication[Symbol.dispose](),
    };
  });
  await expect(writeNewArtifacts(plan, destination)).rejects.toThrow();
  expect((await lstat(destination)).isSymbolicLink()).toBe(true);
  expect(await readdir(target)).toEqual([]);
});

it('keeps the destination absent if writing the staged set fails', async () => {
  const root = await parent();
  const destination = join(root, 'output');
  const conflicting = { ...plan, files: { file: 'one', 'file/nested': 'two' } };
  await expect(writeNewArtifacts(conflicting, destination)).rejects.toThrow();
  await expect(lstat(destination)).rejects.toMatchObject({ code: 'ENOENT' });
  await writeNewArtifacts(plan, destination);
  expect(await checkArtifacts(plan, destination)).toEqual([]);
});

it('rejects destination and ancestor symlinks without touching their targets', async () => {
  const root = await parent();
  const target = join(root, 'target');
  await mkdir(target);
  await symlink(target, join(root, 'link'), 'dir');
  await expect(writeNewArtifacts(plan, join(root, 'link'))).rejects.toThrow();
  await expect(writeNewArtifacts(plan, join(root, 'link', 'output'))).rejects.toThrow();
  expect(await readdir(target)).toEqual([]);
});

it('preserves failed staging and permits a retry when publication is unavailable', async () => {
  const root = await parent();
  const destination = join(root, 'output');
  vi.mocked(retainEntryForPublication).mockImplementationOnce(() => {
    throw new Error('unsupported');
  });
  await expect(writeNewArtifacts(plan, destination)).rejects.toThrow('unavailable or refused');
  await expect(lstat(destination)).rejects.toMatchObject({ code: 'ENOENT' });
  const stages = await readdir(root);
  expect(stages).toHaveLength(1);
  const stage = stages[0];
  if (stage === undefined) throw new Error('Missing preserved staging directory');
  expect(await readFile(join(root, stage, 'nested/file.ts'), 'utf8')).toBe('content\n');
  await writeNewArtifacts(plan, destination);
  expect(await checkArtifacts(plan, destination)).toEqual([]);
  expect(await readFile(join(root, stage, 'nested/file.ts'), 'utf8')).toBe('content\n');
});

it('does not expose a failed preparation and can retry', async () => {
  const root = await parent();
  const destination = join(root, 'output');
  await expect(
    writeNewArtifacts({ ...plan, files: { '../escape': 'bad' } }, destination),
  ).rejects.toThrow('Invalid generated path');
  await expect(lstat(destination)).rejects.toMatchObject({ code: 'ENOENT' });
  await writeNewArtifacts(plan, destination);
  expect(await checkArtifacts(plan, destination)).toEqual([]);
});
