import { expect, it, vi } from 'vitest';
import { testcontainers } from '../../../../../src/infrastructure/engines/testcontainers/testcontainers';

it('reports a corrupted installation only on first operation', async () => {
  vi.doMock('testcontainers', () => {
    throw new Error('module unavailable');
  });
  const runtime = testcontainers();
  await expect(runtime.listByLabel({ key: 'a', value: 'b' })).rejects.toThrow(
    'Missing Luqu dependency "testcontainers"; repair your Luqu installation',
  );
  vi.doUnmock('testcontainers');
});
