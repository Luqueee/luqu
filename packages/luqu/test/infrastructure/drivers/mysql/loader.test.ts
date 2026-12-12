import { expect, it, vi } from 'vitest';
import { loadMysql } from '../../../../src/infrastructure/drivers/mysql/loader';

it('reports a corrupted installation', async () => {
  vi.doMock('mysql2/promise', () => {
    throw new Error('module unavailable');
  });
  await expect(loadMysql()).rejects.toThrow(
    'Missing Luqu dependency "mysql2"; repair your Luqu installation',
  );
  vi.doUnmock('mysql2/promise');
});
