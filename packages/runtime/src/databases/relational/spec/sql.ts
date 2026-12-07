import type { CountStatement, InsertStatement, SelectStatement } from '../driver';
import type { Dialect, SqlQuery } from './model';

function condition(
  dialect: Dialect,
  where: Readonly<Record<string, unknown>>,
  values: unknown[],
): string {
  const terms: string[] = [];
  for (const [name, value] of Object.entries(where)) {
    if (value === null) terms.push(`${dialect.quote(name)} IS NULL`);
    else {
      values.push(value);
      terms.push(`${dialect.quote(name)} = ${dialect.placeholder(values.length)}`);
    }
  }
  return terms.length ? ` WHERE ${terms.join(' AND ')}` : '';
}

/** `SELECT *` of one table with equality filters, ordering and an optional limit. */
export function selectQuery(dialect: Dialect, statement: SelectStatement): SqlQuery {
  const values: unknown[] = [];
  const where = condition(dialect, statement.where, values);
  const order = statement.orderBy.length
    ? ` ORDER BY ${statement.orderBy.map(dialect.quote).join(', ')}`
    : '';
  let limit = '';
  if (statement.limit !== undefined) {
    values.push(statement.limit);
    limit = ` LIMIT ${dialect.placeholder(values.length)}`;
  }
  return {
    text: `SELECT * FROM ${dialect.quote(statement.table)}${where}${order}${limit}`,
    values,
  };
}

/** `COUNT(*)` of one table with equality filters, in the column `count`. */
export function countQuery(dialect: Dialect, statement: CountStatement): SqlQuery {
  const values: unknown[] = [];
  const where = condition(dialect, statement.where, values);
  return {
    text: `SELECT COUNT(*) AS count FROM ${dialect.quote(statement.table)}${where}`,
    values,
  };
}

/** `INSERT` of one row returning it as stored; no values means `DEFAULT VALUES`. */
export function insertQuery(dialect: Dialect, statement: InsertStatement): SqlQuery {
  const entries = Object.entries(statement.values);
  const table = dialect.quote(statement.table);
  if (!entries.length)
    return { text: `INSERT INTO ${table} DEFAULT VALUES RETURNING *`, values: [] };
  const names = entries.map(([name]) => dialect.quote(name)).join(', ');
  const params = entries.map((_, index) => dialect.placeholder(index + 1)).join(', ');
  return {
    text: `INSERT INTO ${table} (${names}) VALUES (${params}) RETURNING *`,
    values: entries.map(([, value]) => value),
  };
}
