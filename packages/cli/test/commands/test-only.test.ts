import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { testProjects } from 'tinfra';

let cwd = '';
const acquired = (name: string) => existsSync(join(cwd, `acquired-${name}`));
const run = (only: string[]) =>
  testProjects({ cwd, runner: 'node:test', files: ['noop.test.mjs'], only });

beforeAll(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'tinfra-test-only-'));
  const entry = JSON.stringify(resolve('packages/tinfra/src/index.ts'));
  await writeFile(join(cwd, 'package.json'), '{"type":"module"}');
  await writeFile(join(cwd, 'noop.test.mjs'), '');
  // Each resource leaves a marker file when it is acquired; `api` depends on `db`.
  await writeFile(
    join(cwd, 'tinfra.config.ts'),
    `import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tinfra, ref } from ${entry};
const dir = ${JSON.stringify(cwd)};
const owned = (name, inputs = {}) => ({
  kind: 'probe', config: {}, inputs,
  provider: { kind: 'probe', ownership: 'owned', outputs: ['url'],
    acquire: async () => {
      writeFileSync(join(dir, 'acquired-' + name), '');
      return { outputs: { url: name }, ready: async () => {}, release: async () => {} };
    } },
});
export default tinfra
  .bind('db', owned('db'))
  .bind('cache', owned('cache'))
  .bind('api', ({ db }) => owned('api', { DB: ref(db, 'url') }));
`,
  );
});
afterAll(async () => {
  if (cwd) await rm(cwd, { recursive: true, force: true });
});

it('hosts only the selected bindings and their dependencies, and rejects unknown names', async () => {
  await expect(run(['missing'])).rejects.toThrow('missing');
  expect(['db', 'cache', 'api'].some(acquired)).toBe(false);
  await run(['api']);
  expect([acquired('db'), acquired('api'), acquired('cache')]).toEqual([true, true, false]);
});
