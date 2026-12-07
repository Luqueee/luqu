import { expect, it, vi } from 'vitest';
import { loadMysql } from '../../src/mysql/loader';

it('reports a missing optional driver', async () => {
  vi.doMock('mysql2/promise', () => {
    throw new Error('module unavailable');
  });
  await expect(loadMysql()).rejects.toThrow('Install "mysql2" to use the mysql database driver');
  vi.doUnmock('mysql2/promise');
});
