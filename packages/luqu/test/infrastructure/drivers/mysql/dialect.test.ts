import { expect, it } from 'vitest';
import { mysqlDialect } from '../../../../src/infrastructure/drivers/mysql/dialect';
import { constraint } from '../../../../src/infrastructure/drivers/mysql/errors';

it('quotes identifiers with backticks and uses ? for every parameter', () => {
  expect(mysqlDialect.quote('a`b')).toBe('`a``b`');
  expect(mysqlDialect.placeholder(1)).toBe('?');
  expect(mysqlDialect.placeholder(5)).toBe('?');
});

it('maps MySQL error codes to portable constraint kinds', () => {
  expect(constraint({ code: 'ER_DUP_ENTRY' })).toEqual({ kind: 'unique' });
  expect(constraint({ code: 'ER_NO_REFERENCED_ROW_2' })?.kind).toBe('foreignKey');
  expect(constraint({ code: 'ER_ROW_IS_REFERENCED_2' })?.kind).toBe('foreignKey');
  expect(constraint({ code: 'ER_CHECK_CONSTRAINT_VIOLATED' })?.kind).toBe('check');
  expect(constraint({ code: 'ER_PARSE_ERROR' })).toBeUndefined();
  expect(constraint('boom')).toBeUndefined();
});

it('names the column of a null violation only, taken from the server message', () => {
  expect(
    constraint({ code: 'ER_BAD_NULL_ERROR', sqlMessage: "Column 'email' cannot be null" }),
  ).toEqual({ kind: 'notNull', column: 'email' });
  expect(
    constraint({ code: 'ER_DUP_ENTRY', sqlMessage: "Duplicate entry 'x' for key 'k'" }),
  ).toEqual({
    kind: 'unique',
  });
});
