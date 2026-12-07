import { expect, it, vi } from 'vitest';
import { loadRedis } from '../../src/redis/loader';

it('reports a missing optional driver', async () => {
  vi.doMock('ioredis', () => {
    throw new Error('module unavailable');
  });
  await expect(loadRedis()).rejects.toThrow('Install "ioredis" to use the redis key-value driver');
  vi.doUnmock('ioredis');
});
