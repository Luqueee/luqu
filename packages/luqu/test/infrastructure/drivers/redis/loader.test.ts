import { expect, it, vi } from 'vitest';
import { loadRedis } from '../../../../src/infrastructure/drivers/redis/loader';

it('reports a corrupted installation', async () => {
  vi.doMock('ioredis', () => {
    throw new Error('module unavailable');
  });
  await expect(loadRedis()).rejects.toThrow(
    'Missing Luqu dependency "ioredis"; repair your Luqu installation',
  );
  vi.doUnmock('ioredis');
});
