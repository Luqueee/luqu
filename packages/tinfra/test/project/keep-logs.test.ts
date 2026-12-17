import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testProjects } from 'tinfra';
import { keepLogs } from '../../src/project/test-run/logs';

let cwd = '';

beforeAll(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'tinfra-keep-logs-'));
  const entry = JSON.stringify(resolve('packages/tinfra/src/index.ts'));
  await writeFile(join(cwd, 'package.json'), '{"type":"module"}');
  await writeFile(join(cwd, 'pass.test.mjs'), '');
  await writeFile(join(cwd, 'fail.test.mjs'), "throw new Error('boom');\n");
  // The probe service writes its own log, which is removed when it is released, as a real one is.
  await writeFile(
    join(cwd, 'tinfra.config.ts'),
    `import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tinfra } from ${entry};
const log = join(${JSON.stringify(cwd)}, 'live.log');
export default tinfra.bind('api', {
  kind: 'probe', config: {}, inputs: {},
  provider: { kind: 'probe', ownership: 'owned', outputs: ['log'],
    acquire: async () => {
      writeFileSync(log, 'hello from api\\n');
      return { outputs: { log }, ready: async () => {}, release: async () => rmSync(log) };
    } },
});
`,
  );
});
afterAll(() => rm(cwd, { recursive: true, force: true }));

const runs = (dir: string) => readdir(join(cwd, dir));

describe('tinfra test logs', () => {
  it('copies the logs after a passing run', async () => {
    await testProjects({
      cwd,
      runner: 'node:test',
      files: ['pass.test.mjs'],
      logs: { dir: 'kept-pass' },
    });
    const [run] = await runs('kept-pass');
    expect(await readFile(join(cwd, 'kept-pass', run ?? '', 'api.log'), 'utf8')).toBe(
      'hello from api\n',
    );
  });

  it('copies the logs after a failing run', async () => {
    await expect(
      testProjects({
        cwd,
        runner: 'node:test',
        files: ['fail.test.mjs'],
        logs: { dir: 'kept-fail' },
      }),
    ).rejects.toThrow();
    const [run] = await runs('kept-fail');
    expect(await readFile(join(cwd, 'kept-fail', run ?? '', 'api.log'), 'utf8')).toBe(
      'hello from api\n',
    );
  });

  it('keeps nothing without the option', async () => {
    await testProjects({ cwd, runner: 'node:test', files: ['pass.test.mjs'] });
    expect(existsSync(join(cwd, 'kept-none'))).toBe(false);
    expect((await readdir(cwd)).filter((name) => name.startsWith('kept-none'))).toEqual([]);
  });
});

describe('keepLogs retention', () => {
  it('keeps the newest runs and leaves foreign entries alone', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tinfra-retention-'));
    try {
      for (const old of ['20260101-000000', '20260102-000000', '20260103-000000'])
        await mkdir(join(dir, old));
      await mkdir(join(dir, 'notes'));
      await writeFile(join(dir, '20260101-000001'), 'a file, not a run');
      const log = join(dir, 'source.log');
      await writeFile(log, 'x');
      await keepLogs({ api: { log } }, { dir, keep: 2, now: new Date('2026-12-17T15:45:01Z') });
      expect((await readdir(dir)).toSorted()).toEqual(
        ['20260103-000000', '20260101-000001', '20261217-154501', 'notes', 'source.log'].toSorted(),
      );
      expect(await readFile(join(dir, '20261217-154501', 'api.log'), 'utf8')).toBe('x');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
