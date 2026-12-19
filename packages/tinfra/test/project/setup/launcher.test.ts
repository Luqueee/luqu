import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, expect, it } from 'vitest';
import { workspaceCli } from '../../../src/project/launcher/launch';

let dir = '';
afterEach(() => rm(dir, { recursive: true, force: true }));

async function cliDir(name: string, built: boolean) {
  dir = await mkdtemp(join(tmpdir(), 'tinfra-launcher-'));
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name }));
  if (built) {
    await mkdir(join(dir, 'dist/commands'), { recursive: true });
    await writeFile(join(dir, 'dist/commands/bin.js'), '');
  }
  return pathToFileURL(`${dir}/`);
}

it('uses the built @tinfra/cli beside the package in a checkout', async () => {
  const root = await cliDir('@tinfra/cli', true);
  expect(workspaceCli(root)).toBe(join(dir, 'dist/commands/bin.js'));
});

it('falls back to the published CLI when the sibling is not built', async () => {
  expect(workspaceCli(await cliDir('@tinfra/cli', false))).toBeUndefined();
});

it('ignores an unrelated package that happens to sit beside it', async () => {
  // In an installed `node_modules/tinfra`, the sibling `node_modules/cli` is some other package.
  expect(workspaceCli(await cliDir('cli', true))).toBeUndefined();
});

it('finds the CLI of this checkout', () => {
  expect(workspaceCli()).toMatch(/packages\/cli\/dist\/commands\/bin\.js$/);
});
