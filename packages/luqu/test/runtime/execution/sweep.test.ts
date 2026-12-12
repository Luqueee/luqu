import { hostname } from 'node:os';
import { describe, expect, it } from 'vitest';
import { withSession } from '../../../src/runtime/execution';
import type { Lease, Resource } from '../../../src/runtime/resources';

function resource(events: string[]): Resource {
  return {
    kind: 'test',
    config: {},
    inputs: {},
    provider: {
      kind: 'test',
      ownership: 'owned',
      outputs: ['url'],
      async acquire() {
        events.push('acquire');
        const lease: Lease<Record<string, string>> = {
          outputs: { url: 'a' },
          async ready() {},
          async release() {},
        };
        return lease;
      },
    },
  };
}

function platform(list: () => Promise<readonly { id: string; value: string }[]>, events: string[]) {
  return {
    capability: 'containers' as const,
    run: () => Promise.reject(new Error('unused')),
    build: async () => 'built',
    listByLabel: async () => [],
    list,
    removeAll: async (ids: readonly string[]) => void events.push(`remove ${ids.join()}`),
  };
}

describe('the sweep at session start', () => {
  it('removes the leftovers of a dead run before anything is acquired', async () => {
    const events: string[] = [];
    const containers = platform(
      async () => [{ id: 'dead', value: `${hostname()}:${2 ** 22}:1` }],
      events,
    );
    await withSession({ a: resource(events) }, async () => {}, { capabilities: { containers } });
    expect(events[0]).toBe('remove dead');
  });

  it('starts the session even when listing fails', async () => {
    const containers = platform(() => Promise.reject(new Error('daemon down')), []);
    await expect(
      withSession({ a: resource([]) }, async () => 'ok', { capabilities: { containers } }),
    ).resolves.toBe('ok');
  });
});
