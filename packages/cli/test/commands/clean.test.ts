import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { cleanProjects } from 'tinfra';

const dirs: string[] = [];
const entry = JSON.stringify(resolve('packages/tinfra/src/index.ts'));

async function project(config: (dir: string) => string): Promise<string> {
  const cwd = await mkdtemp(join(tmpdir(), 'tinfra-clean-'));
  dirs.push(cwd);
  await writeFile(join(cwd, 'package.json'), '{"type":"module"}');
  await writeFile(join(cwd, 'tinfra.config.ts'), config(cwd));
  return cwd;
}

beforeAll(() => void dirs.splice(0));
afterAll(async () => {
  await Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

it('removes the containers of a dead run through the project platform and says which', async () => {
  const cwd = await project(
    (dir) => `import { writeFileSync } from 'node:fs';
import { tinfra } from ${entry};
const dead = ${JSON.stringify(`${hostname()}:4194304:1`)};
export default tinfra.use({
  capability: 'containers',
  run: async () => { throw new Error('unused'); },
  listByLabel: async () => [],
  list: async () => [{ id: 'dead', value: dead }, { id: 'foreign', value: 'x' }],
  removeAll: async (ids) => writeFileSync(${JSON.stringify(join(dir, 'removed.txt'))}, ids.join()),
});
`,
  );
  expect(await cleanProjects({ cwd })).toEqual(['dead']);
  expect(await readFile(join(cwd, 'removed.txt'), 'utf8')).toBe('dead');
});

it('explains that a project without a container platform has nothing to clean', async () => {
  const cwd = await project(() => `import { tinfra } from ${entry};\nexport default tinfra;\n`);
  await expect(cleanProjects({ cwd })).rejects.toThrow('No container platform');
});
