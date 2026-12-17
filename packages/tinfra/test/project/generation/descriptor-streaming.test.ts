import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { descriptorAdapter } from '../../../src/project/generation/adapters';
import { prepareBinding } from '../../../src/project/generation/prepare';

const fixtures = new URL('../../sources/compiler/fixtures/descriptors/', import.meta.url);
const methods = ['Unary', 'Watch', 'Upload', 'Work'];

it('generates and type-checks clients for every method kind', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'tinfra-streaming-'));
  try {
    await mkdir(join(cwd, 'node_modules'));
    for (const [from, to] of [
      ['node_modules/@tinfra', '@tinfra'],
      ['packages/tinfra/node_modules/@bufbuild', '@bufbuild'],
      ['node_modules/tinfra', 'tinfra'],
    ] as const)
      await symlink(join(process.cwd(), from), join(cwd, 'node_modules', to));
    await writeFile(join(cwd, 'package.json'), '{"type":"module"}');
    await writeFile(join(cwd, 'service.pb'), await readFile(new URL('streaming.pb', fixtures)));
    const options = {
      cwd,
      name: 'api',
      source: { kind: 'descriptor', path: 'service.pb' },
      registry: new Map([['descriptor', descriptorAdapter]]),
      signal: new AbortController().signal,
    };
    await prepareBinding({ ...options, write: true });
    const client = await readFile(join(cwd, '.tinfra/api/client.ts'), 'utf8');
    for (const method of methods) {
      const name = method.toLowerCase();
      expect(client).toContain(`"${name}": transport.bind(service0.method["${name}"])`);
    }
    await writeFile(
      join(cwd, 'usage.ts'),
      `
import { createClient } from './.tinfra/api/client.js';
async function probe() {
  const client = (await createClient({ security: { kind: 'insecure' } })({ url: 'http://localhost:5000' }))['fixture.streaming.Channel'];
  const pong = await client.unary.call({ requestId: 'a', sequence: 1n });
  const id: string = pong.requestId;
  const work = client.work.open({ metadata: { 'x-id': ['a'] } });
  await work.send({ requestId: 'a', sequence: 1n });
  // @ts-expect-error sequence is uint64
  await work.send({ sequence: 1 });
  for await (const reply of work) { const status: number = reply.grpcStatus; void status; }
  for await (const reply of client.watch.open({ requestId: 'a' })) { const id: string = reply.requestId; void id; }
  const upload = client.upload.open();
  await upload.send({ requestId: 'a' });
  // @ts-expect-error a unary method has no open()
  client.unary.open();
  // @ts-expect-error a streaming method has no call()
  client.work.call({});
  return id;
}
void probe;
`,
    );
    const checked = spawnSync(
      join(process.cwd(), 'node_modules/.bin/tsc'),
      [
        '--noEmit',
        '--strict',
        '--skipLibCheck',
        '--target',
        'es2022',
        '--lib',
        'esnext,dom',
        '--module',
        'esnext',
        '--moduleResolution',
        'bundler',
        join(cwd, 'usage.ts'),
      ],
      { cwd, encoding: 'utf8' },
    );
    expect(checked.stdout).toBe('');
    expect(checked.status).toBe(0);
    expect(await prepareBinding({ ...options, write: false })).toEqual([]);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}, 60_000);
