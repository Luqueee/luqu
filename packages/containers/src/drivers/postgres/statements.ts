import type { CountStatement, InsertStatement, SelectStatement } from '@luqu/runtime';
import { quote } from './admin';

/** A parameterized query: the text never contains a value. */
export interface Query {
  readonly sql: string;
  readonly values: unknown[];
}

function condition(where: Readonly<Record<string, unknown>>, values: unknown[]): string {
  const terms: string[] = [];
  for (const [name, value] of Object.entries(where)) {
    if (value === null) terms.push(`${quote(name)} IS NULL`);
    else {
      values.push(value);
      terms.push(`${quote(name)} = $${values.length}`);
    }
  }
  return terms.length ? ` WHERE ${terms.join(' AND ')}` : '';
}

/** `SELECT *` of one table with equality filters, ordering and an optional limit. */
export function selectQuery(statement: SelectStatement): Query {
  const values: unknown[] = [];
  const where = condition(statement.where, values);
  const order = statement.orderBy.length
    ? ` ORDER BY ${statement.orderBy.map(quote).join(', ')}`
    : '';
  let limit = '';
  if (statement.limit !== undefined) {
    values.push(statement.limit);
    limit = ` LIMIT $${values.length}`;
  }
  return { sql: `SELECT * FROM ${quote(statement.table)}${where}${order}${limit}`, values };
}

/** `count(*)` of one table with equality filters, as an integer. */
export function countQuery(statement: CountStatement): Query {
  const values: unknown[] = [];
  const where = condition(statement.where, values);
  return {
    sql: `SELECT count(*)::int AS count FROM ${quote(statement.table)}${where}`,
    values,
  };
}

/** `INSERT` of one row returning it as stored; no values means `DEFAULT VALUES`. */
export function insertQuery(statement: InsertStatement): Query {
  const entries = Object.entries(statement.values);
  const table = quote(statement.table);
  if (!entries.length)
    return { sql: `INSERT INTO ${table} DEFAULT VALUES RETURNING *`, values: [] };
  const names = entries.map(([name]) => quote(name)).join(', ');
  const params = entries.map((_, index) => `$${index + 1}`).join(', ');
  return {
    sql: `INSERT INTO ${table} (${names}) VALUES (${params}) RETURNING *`,
    values: entries.map(([, value]) => value),
  };
}
