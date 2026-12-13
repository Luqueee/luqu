import { expect, it, vi } from 'vitest';
import { readCatalog } from '../../../../src/infrastructure/drivers/postgres/catalog';

it('maps catalog columns and preserves primary key order', async () => {
  const query = vi
    .fn()
    .mockResolvedValueOnce({
      rows: [
        { table_name: 'items', column_name: 'a', data_type: 'integer', is_nullable: 'NO' },
        { table_name: 'items', column_name: 'b', data_type: 'numeric', is_nullable: 'YES' },
        { table_name: 'items', column_name: 'c', data_type: 'ARRAY', is_nullable: 'YES' },
        { table_name: 'items', column_name: 'd', data_type: 'bytea', is_nullable: 'NO' },
        {
          table_name: 'items',
          column_name: 'e',
          data_type: 'timestamp with time zone',
          is_nullable: 'NO',
        },
        {
          table_name: 'items',
          column_name: 'f',
          data_type: 'boolean',
          is_nullable: 'NO',
          column_default: 'false',
          is_identity: 'NO',
          identity_generation: null,
          is_generated: 'NEVER',
        },
        {
          table_name: 'items',
          column_name: 'g',
          data_type: 'integer',
          is_nullable: 'NO',
          column_default: null,
          is_identity: 'YES',
          identity_generation: 'BY DEFAULT',
          is_generated: 'NEVER',
        },
        {
          table_name: 'items',
          column_name: 'h',
          data_type: 'integer',
          is_nullable: 'NO',
          column_default: null,
          is_identity: 'YES',
          identity_generation: 'ALWAYS',
          is_generated: 'NEVER',
        },
        {
          table_name: 'items',
          column_name: 'i',
          data_type: 'integer',
          is_nullable: 'YES',
          column_default: '(a * 2)',
          is_identity: 'NO',
          identity_generation: null,
          is_generated: 'ALWAYS',
        },
      ],
    })
    .mockResolvedValueOnce({
      rows: [
        { table_name: 'items', column_name: 'b' },
        { table_name: 'items', column_name: 'a' },
      ],
    });
  expect(await readCatalog({ query }, 'shop')).toEqual({
    items: {
      columns: {
        a: { type: 'number', nullable: false },
        b: { type: 'string', nullable: true },
        c: { type: 'json', nullable: true },
        d: { type: 'bytes', nullable: false },
        e: { type: 'date', nullable: false },
        f: { type: 'boolean', nullable: false, default: true },
        g: { type: 'number', nullable: false, default: true },
        h: { type: 'number', nullable: false, generated: true },
        i: { type: 'number', nullable: true, generated: true },
      },
      primaryKey: ['b', 'a'],
    },
  });
  expect(query.mock.calls[0]?.[1]).toEqual(['shop']);
});
