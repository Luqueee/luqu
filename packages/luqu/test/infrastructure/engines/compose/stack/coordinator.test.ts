import { beforeEach, expect, it, vi } from 'vitest';
import type { Topology } from '../../../../../src/sources/compose/topology';

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  outputs: vi.fn(),
  ready: vi.fn(),
}));
vi.mock('../../../../../src/infrastructure/engines/compose/stack/lifetime', () => mocks);
vi.mock('../../../../../src/infrastructure/engines/compose/stack/readiness', () => ({
  ready: mocks.ready,
}));
import { composeStack } from '../../../../../src/infrastructure/engines/compose/stack';

const topology: Topology = {
  files: [],
  env: {},
  services: Object.fromEntries(
    ['db', 'worker'].map((name) => [
      name,
      {
        name,
        image: 'image',
        ports: [],
        environment: {},
        dependsOn: [],
        healthcheck: false,
        hints: {},
      },
    ]),
  ),
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.start.mockResolvedValue({});
  mocks.stop.mockResolvedValue(undefined);
  mocks.outputs.mockResolvedValue({ host: '127.0.0.1' });
});

it('shares startup and stops only after the final lease', async () => {
  const resources = composeStack(topology);
  const context = {
    id: 'db',
    session: 'test',
    signal: new AbortController().signal,
    capabilities: {},
    report: () => {},
  };
  const db = resources.db;
  const worker = resources.worker;
  if (!db || !worker) throw new Error('services missing');
  const [first, second] = await Promise.all([
    db.provider.acquire({}, {}, context),
    worker.provider.acquire({}, {}, context),
  ]);
  expect(mocks.start).toHaveBeenCalledTimes(1);
  await first.release({ signal: context.signal });
  expect(mocks.stop).not.toHaveBeenCalled();
  await second.release({ signal: context.signal });
  expect(mocks.stop).toHaveBeenCalledTimes(1);
});
