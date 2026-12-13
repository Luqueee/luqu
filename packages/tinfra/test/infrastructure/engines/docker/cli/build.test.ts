import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createCliRuntime } from '../../../../../src/infrastructure/engines/docker/cli';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

function decode(value: unknown): string[] {
  if (!Array.isArray(value) || !value.every((item): item is string => typeof item === 'string'))
    throw new Error('Expected a list of strings');
  return value;
}

async function fakeDocker() {
  const dir = await mkdtemp(join(tmpdir(), 'tinfra-docker-build-'));
  directories.push(dir);
  const log = join(dir, 'calls');
  const binary = join(dir, 'docker');
  await writeFile(
    binary,
    `#!${process.execPath}
const args = process.argv.slice(2);
require('node:fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
if (args.some((arg) => arg.endsWith('/fail'))) { console.error('#5 RUN exit 1'); console.error('ERROR: failed to solve'); process.exitCode = 1; }
`,
    { mode: 0o755 },
  );
  return {
    binary,
    calls: async () =>
      (await readFile(log, 'utf8'))
        .trim()
        .split('\n')
        .map((line) => decode(JSON.parse(line))),
  };
}

const signal = () => new AbortController().signal;

describe('Docker CLI build', () => {
  it('passes the options as arguments and gives the same reference every time', async () => {
    const fake = await fakeDocker();
    const runtime = createCliRuntime({ binary: fake.binary });
    const spec = {
      context: 'app',
      dockerfile: 'Dockerfile.dev',
      target: 'dev',
      args: { A: '1 2' },
    };
    const tag = await runtime.build(spec, { signal: signal() });
    expect(tag).toMatch(/^tinfra-build:[0-9a-f]{16}$/);
    expect(await runtime.build(spec, { signal: signal() })).toBe(tag);
    const context = resolve('app');
    expect((await fake.calls())[0]).toEqual([
      'build',
      '--progress=plain',
      '-t',
      tag,
      '-f',
      resolve(context, 'Dockerfile.dev'),
      '--target',
      'dev',
      '--build-arg',
      'A=1 2',
      context,
    ]);
  });

  it('fails with the end of the builder output', async () => {
    const fake = await fakeDocker();
    const runtime = createCliRuntime({ binary: fake.binary });
    const error = await runtime
      .build({ context: 'fail' }, { signal: signal() })
      .catch((cause: unknown) => cause);
    expect(String(error)).toContain('ERROR: failed to solve');
  });

  it('reports the lines the builder prints while it works', async () => {
    const fake = await fakeDocker();
    const lines: string[] = [];
    await createCliRuntime({ binary: fake.binary })
      .build({ context: 'fail' }, { signal: signal(), onProgress: (line) => lines.push(line) })
      .catch(() => undefined);
    expect(lines).toEqual(['#5 RUN exit 1', 'ERROR: failed to solve']);
  });
});
