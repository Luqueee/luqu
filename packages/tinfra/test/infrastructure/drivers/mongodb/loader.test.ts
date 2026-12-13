import { expect, it, vi } from 'vitest';
import { loadMongo } from '../../../../src/infrastructure/drivers/mongodb/loader';

it('reports a corrupted installation', async () => {
  vi.doMock('mongodb', () => {
    throw new Error('module unavailable');
  });
  await expect(loadMongo()).rejects.toThrow(
    'Missing Tinfra dependency "mongodb"; repair your Tinfra installation',
  );
  vi.doUnmock('mongodb');
});
