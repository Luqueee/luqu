import { expect, it } from 'vitest';
import { countQuery, insertQuery, selectQuery } from '../../../src/drivers/postgres/statements';

it('quotes identifiers, parameterizes values and renders null as IS NULL', () => {
  expect(
    selectQuery({ table: 'a"b', where: { 'x"y': null, id: 2 }, orderBy: ['id'], limit: 1 }),
  ).toEqual({
    sql: 'SELECT * FROM "a""b" WHERE "x""y" IS NULL AND "id" = $1 ORDER BY "id" LIMIT $2',
    values: [2, 1],
  });
  expect(selectQuery({ table: 'pairs', where: { a: 1, b: 'x' }, orderBy: [] })).toEqual({
    sql: 'SELECT * FROM "pairs" WHERE "a" = $1 AND "b" = $2',
    values: [1, 'x'],
  });
  expect(selectQuery({ table: 't', where: {}, orderBy: ['a', 'b'] }).sql).toBe(
    'SELECT * FROM "t" ORDER BY "a", "b"',
  );
  expect(countQuery({ table: 'a"b', where: { id: 2 } })).toEqual({
    sql: 'SELECT count(*)::int AS count FROM "a""b" WHERE "id" = $1',
    values: [2],
  });
});

it('keeps a hostile value out of the query text', () => {
  const hostile = `1'; DROP TABLE users; --`;
  const query = selectQuery({ table: 'users', where: { name: hostile }, orderBy: [] });
  expect(query.sql).not.toContain('DROP');
  expect(query.values).toEqual([hostile]);
});

it('inserts with parameters, returns the row, and uses DEFAULT VALUES when nothing is set', () => {
  expect(insertQuery({ table: 'a"b', values: { 'n"ame': 'x', id: null } })).toEqual({
    sql: 'INSERT INTO "a""b" ("n""ame", "id") VALUES ($1, $2) RETURNING *',
    values: ['x', null],
  });
  expect(insertQuery({ table: 't', values: {} })).toEqual({
    sql: 'INSERT INTO "t" DEFAULT VALUES RETURNING *',
    values: [],
  });
});
