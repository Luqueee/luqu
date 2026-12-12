import { expect, it } from 'vitest';
import { postgresDialect } from '../../../../src/infrastructure/drivers/postgres/dialect';
import { constraint } from '../../../../src/infrastructure/drivers/postgres/errors';

it('quotes identifiers and numbers parameters', () => {
  expect(postgresDialect.quote('a"b')).toBe('"a""b"');
  expect(postgresDialect.placeholder(2)).toBe('$2');
});

it('maps SQLSTATE codes to portable constraint kinds and keeps the column', () => {
  expect(constraint({ code: '23505' })).toEqual({ kind: 'unique' });
  expect(constraint({ code: '23503', column: 'invoice_id' })).toEqual({
    kind: 'foreignKey',
    column: 'invoice_id',
  });
  expect(constraint({ code: '23502' })?.kind).toBe('notNull');
  expect(constraint({ code: '23514' })?.kind).toBe('check');
  expect(constraint({ code: '42P01' })).toBeUndefined();
  expect(constraint('boom')).toBeUndefined();
});
