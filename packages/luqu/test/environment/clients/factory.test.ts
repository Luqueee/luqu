import { expect, it } from 'vitest';
import { luqu } from '../../../src/environment';

it('disposes the factory client before its owned resource, including on failure', async () => {
  const events: string[] = [];
  const resource = {
    kind: 'fake',
    config: {},
    inputs: {},
    provider: {
      kind: 'fake',
      ownership: 'owned' as const,
      outputs: ['url'],
      acquire: async () => ({
        outputs: { url: 'http://example.test' },
        ready: async () => {},
        release: async () => void events.push('release'),
      }),
    },
  };
  const lq = luqu
    .bind('api', resource, {
      client: async (outputs) => ({
        url: outputs['url'],
        [Symbol.asyncDispose]: async () => void events.push('client'),
      }),
    })
    .value(
      'failure',
      () => {
        throw new Error('failure');
      },
      { scope: 'test', needs: ['api'] },
    );
  await expect(lq.start(['failure'])).rejects.toThrow('failure');
  expect(events).toEqual(['client', 'release']);
  const first = await lq.start(['api']);
  const second = await lq.start(['api']);
  expect(first.api.client).not.toBe(second.api.client);
  await first[Symbol.asyncDispose]();
  await second[Symbol.asyncDispose]();
  expect(events).toEqual(['client', 'release', 'client', 'release', 'client', 'release']);
});
