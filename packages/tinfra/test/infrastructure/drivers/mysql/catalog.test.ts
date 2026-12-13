import { expect, it, vi } from 'vitest';
import { readCatalog } from '../../../../src/infrastructure/drivers/mysql/catalog';

const column = (
  name: string,
  type: string,
  options: { nullable?: boolean; extra?: string; fallback?: string } = {},
) => ({
  table_name: 'items',
  column_name: name,
  data_type: type,
  is_nullable: options.nullable ? 'YES' : 'NO',
  column_default: options.fallback ?? null,
  extra: options.extra ?? '',
});

it('maps types, defaults and generated columns, and keeps the primary key order', async () => {
  const query = vi
    .fn()
    .mockResolvedValueOnce([
      [
        column('a', 'int', { extra: 'auto_increment' }),
        column('b', 'decimal', { nullable: true }),
        column('c', 'json', { nullable: true }),
        column('d', 'blob'),
        column('e', 'datetime', { extra: 'DEFAULT_GENERATED' }),
        column('f', 'varchar', { fallback: 'x' }),
        column('g', 'int', { nullable: true, extra: 'VIRTUAL GENERATED' }),
        column('h', 'bigint'),
      ],
    ])
    .mockResolvedValueOnce([
      [
        { table_name: 'items', column_name: 'b' },
        { table_name: 'items', column_name: 'a' },
      ],
    ]);
  expect(await readCatalog({ query })).toEqual({
    items: {
      columns: {
        a: { type: 'number', nullable: false, default: true },
        b: { type: 'string', nullable: true },
        c: { type: 'json', nullable: true },
        d: { type: 'bytes', nullable: false },
        e: { type: 'date', nullable: false, default: true },
        f: { type: 'string', nullable: false, default: true },
        g: { type: 'number', nullable: true, generated: true },
        h: { type: 'string', nullable: false },
      },
      primaryKey: ['b', 'a'],
    },
  });
});
