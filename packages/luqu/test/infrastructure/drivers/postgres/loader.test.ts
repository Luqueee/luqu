import { expect, it, vi } from 'vitest';
import { loadPostgres } from '../../../../src/infrastructure/drivers/postgres/loader';

it('reports a corrupted installation', async () => {
  vi.doMock('pg', () => {
    throw new Error('module unavailable');
  });
  await expect(loadPostgres()).rejects.toThrow(
    'Missing Luqu dependency "pg"; repair your Luqu installation',
  );
  vi.doUnmock('pg');
});
