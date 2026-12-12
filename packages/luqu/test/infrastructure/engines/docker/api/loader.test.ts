import { expect, it, vi } from 'vitest';
import { createApiRuntime } from '../../../../../src/infrastructure/engines/docker/api';

it('reports a corrupted installation only on first operation', async () => {
  vi.doMock('dockerode', () => {
    throw new Error('module unavailable');
  });
  const runtime = createApiRuntime();
  await expect(runtime.listByLabel({ key: 'a', value: 'b' })).rejects.toThrow(
    'Missing Luqu dependency "dockerode"; repair your Luqu installation',
  );
  vi.doUnmock('dockerode');
});
