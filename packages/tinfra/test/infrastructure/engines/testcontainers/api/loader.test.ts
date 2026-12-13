import { expect, it, vi } from 'vitest';
import { testcontainers } from '../../../../../src/infrastructure/engines/testcontainers/testcontainers';

it('reports a corrupted installation only on first operation', async () => {
  vi.doMock('testcontainers', () => {
    throw new Error('module unavailable');
  });
  const runtime = testcontainers();
  await expect(runtime.listByLabel({ key: 'a', value: 'b' })).rejects.toThrow(
    'Missing Tinfra dependency "testcontainers"; repair your Tinfra installation',
  );
  vi.doUnmock('testcontainers');
});
