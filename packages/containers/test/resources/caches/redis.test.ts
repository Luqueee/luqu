import { withSession } from '@luqu/runtime';
import type { ContainerRuntime, ContainerSpec } from '@luqu/runtime';
import { expect, it } from 'vitest';
import { redis } from '../../../src/resources';

async function start(options?: Parameters<typeof redis>[0]) {
  const specs: ContainerSpec[] = [];
  const execs: (readonly string[])[] = [];
  const runtime: ContainerRuntime = {
    async run(spec) {
      specs.push(spec);
      return {
        id: 'c1',
        host: '127.0.0.1',
        ports: { 6379: 49300 },
        async exec(command) {
          execs.push(command);
          return { exitCode: 0, stdout: '' };
        },
        logs: async () => '',
        remove: async () => {},
      };
    },
    build: async () => 'built',
    listByLabel: async () => [],
    list: async () => [],
    removeAll: async () => {},
  };
  const outputs = await withSession({ cache: redis(options) }, async (s) => s.outputs.cache, {
    capabilities: { containers: runtime },
  });
  return { outputs, spec: specs[0], exec: execs[0] };
}

it('is open by default and answers PING', async () => {
  const { outputs, spec, exec } = await start();
  expect(spec).toMatchObject({ image: 'redis:7', ports: [6379] });
  expect(spec?.command).toBeUndefined();
  expect(outputs?.url).toBe('redis://127.0.0.1:49300');
  expect(exec).toEqual(['redis-cli', '-h', '127.0.0.1', 'ping']);
});

it('requires the password in the server, the probe and the URL, encoded', async () => {
  const { outputs, spec, exec } = await start({ password: 'p@ss/w' });
  expect(spec?.command).toEqual(['redis-server', '--requirepass', 'p@ss/w']);
  expect(exec).toEqual([
    'redis-cli',
    '-h',
    '127.0.0.1',
    '-a',
    'p@ss/w',
    '--no-auth-warning',
    'ping',
  ]);
  expect(new URL(outputs?.url ?? '').password).toBe('p%40ss%2Fw');
});
