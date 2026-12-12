import { withSession } from '../../../../src/runtime/execution';
import type { ContainerRuntime, ContainerSpec } from '../../../../src/runtime/containers';
import { expect, it } from 'vitest';
import { postgres } from '../../../../src/infrastructure/resources';

async function start(options?: Parameters<typeof postgres>[0]) {
  const specs: ContainerSpec[] = [];
  const execs: (readonly string[])[] = [];
  const runtime: ContainerRuntime = {
    async run(spec) {
      specs.push(spec);
      return {
        id: 'c1',
        host: '127.0.0.1',
        ports: Object.fromEntries(spec.ports.map((port) => [port, 49200])),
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
  const outputs = await withSession({ db: postgres(options) }, async (s) => s.outputs.db, {
    capabilities: { containers: runtime },
  });
  return { outputs, spec: specs[0], exec: execs[0] };
}

it('configures the server and builds a connection URL', async () => {
  const { outputs, spec } = await start({ user: 'app', password: 'p@ss/w:rd', database: 'shop' });
  expect(spec).toMatchObject({
    image: 'postgres:17',
    ports: [5432],
    env: { POSTGRES_USER: 'app', POSTGRES_PASSWORD: 'p@ss/w:rd', POSTGRES_DB: 'shop' },
  });
  expect(outputs?.url).toBe('postgres://app:p%40ss%2Fw%3Ard@127.0.0.1:49200/shop');
  expect(new URL(outputs?.url ?? '').password).toBe('p%40ss%2Fw%3Ard');
});

it('waits for TCP readiness, not for the init-phase socket server', async () => {
  const { exec } = await start();
  expect(exec).toEqual(['pg_isready', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'app']);
});

it('lets the user choose the image, the container port, the host port and the environment', async () => {
  const { spec } = await start({
    image: 'postgres:16',
    port: 5433,
    hostPort: 40_000,
    env: { POSTGRES_USER: 'override', EXTRA: '1' },
  });
  expect(spec).toMatchObject({
    image: 'postgres:16',
    ports: [5433],
    hostPorts: { 5433: 40_000 },
    env: { POSTGRES_USER: 'override', EXTRA: '1', POSTGRES_DB: 'app' },
  });
});
