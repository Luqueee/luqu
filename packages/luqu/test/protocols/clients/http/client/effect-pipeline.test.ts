import { describe, expect, it, vi } from 'vitest';
import { http } from '../../../../../src/protocols/clients/http';
import { contract, paramsSchema, stringSchema } from './fixtures';

describe('HTTP execution failures', () => {
  it('preserves transport rejection identity for every operation API', async () => {
    const reason = { message: 'transport failed' };
    const fetch = vi.fn<typeof globalThis.fetch>(async () => {
      throw reason;
    });
    const client = http.client({ baseUrl: 'http://example.test', contract, fetch });

    await expect(client.call('health')).rejects.toBe(reason);
    await expect(client.result('health')).rejects.toBe(reason);
    await expect(client.raw('health')).rejects.toBe(reason);
  });

  it('preserves request and response schema rejection identity', async () => {
    const reason = new Error('schema failed');
    const failingSchema = {
      '~standard': {
        ...stringSchema['~standard'],
        validate: async () => {
          throw reason;
        },
      },
    };
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json('ok'));
    const client = http.client({
      baseUrl: 'http://example.test',
      contract: http.define({
        request: {
          method: 'GET',
          path: '/:id',
          params: {
            '~standard': {
              ...paramsSchema['~standard'],
              validate: async () => {
                throw reason;
              },
            },
          },
          response: stringSchema,
        },
        response: { method: 'GET', path: '/', response: failingSchema },
      }),
      fetch,
    });

    await expect(client.call('request', { id: 'one' })).rejects.toBe(reason);
    expect(fetch).not.toHaveBeenCalled();
    await expect(client.call('response')).rejects.toBe(reason);
    await expect(client.result('response')).rejects.toBe(reason);
    await expect(client.raw('response')).rejects.toBe(reason);
  });

  it('forwards the exact signal and preserves the transport abort reason', async () => {
    const controller = new AbortController();
    const reason = new DOMException('Canceled', 'AbortError');
    const fetch = vi.fn<typeof globalThis.fetch>((_url, init) => {
      expect(init?.signal).toBe(controller.signal);
      return new Promise<Response>((_resolve, reject) => {
        controller.signal.addEventListener('abort', () => reject(controller.signal.reason), {
          once: true,
        });
        controller.abort(reason);
      });
    });
    const client = http.client({ baseUrl: 'http://example.test', contract, fetch });
    const pending = client.raw('health', { signal: controller.signal });
    await expect(pending).rejects.toBe(reason);
  });
});
