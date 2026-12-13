import { defineRelationalDriver } from '../../../runtime/databases';
import { relationalIsolation } from '../../../runtime/providers/isolation';
import type { IsolatingSpec, RelationalDriver } from '../../../runtime/databases';
import type { Isolation } from '../../../runtime/resources';
import type { Connection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { primaryKey, readCatalog } from './catalog';
import { mysqlDialect } from './dialect';
import { constraint, refused } from './errors';
import { mysqlIsolationSpec } from './isolation';
import { loadMysql } from './loader';

const { quote } = mysqlDialect;

/** `query` expands objects and arrays into SQL fragments; JSON values travel as text. */
const bind = (value: unknown): unknown =>
  typeof value === 'object' &&
  value !== null &&
  !(value instanceof Date) &&
  !(value instanceof Uint8Array)
    ? JSON.stringify(value)
    : value;

/**
 * MySQL 8 authenticates with `caching_sha2_password`, which over a connection without TLS needs the
 * server's public key. Fetching it is safe only when nobody can sit on the path: on loopback, where
 * the containers Tinfra starts listen. Anywhere else the connection must use TLS or the URL must opt in.
 */
const loopback = (url: string) =>
  ['127.0.0.1', 'localhost', '[::1]'].includes(URL.canParse(url) ? new URL(url).hostname : '');

async function connect(outputs: Readonly<Record<string, string>>, signal: AbortSignal) {
  const { createConnection } = await loadMysql();
  const connecting = createConnection({
    uri: outputs['url'] ?? '',
    allowPublicKeyRetrieval: loopback(outputs['url'] ?? ''),
    // bigint and decimal as strings, like pg: a JS number would lose precision.
    supportBigNumbers: true,
    bigNumberStrings: true,
  });
  connecting.catch(() => undefined);
  const cancelled = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
  );
  try {
    signal.throwIfAborted();
    return await Promise.race([connecting, cancelled]);
  } catch {
    // A connection that opens after the failure is closed, so none is left behind.
    void connecting.then((client) => client.end()).catch(() => undefined);
    throw refused();
  }
}

/** MySQL has no RETURNING: insert, then read the row back by its primary key. */
async function insert(
  client: Connection,
  { table, values }: { readonly table: string; readonly values: Readonly<Record<string, unknown>> },
): Promise<unknown> {
  const names = Object.keys(values);
  const marks = names.map(() => '?').join(', ');
  const [result] = await client.query<ResultSetHeader>(
    `INSERT INTO ${quote(table)} (${names.map(quote).join(', ')}) VALUES (${marks})`,
    names.map((name) => bind(values[name])),
  );
  const key = await primaryKey(client, table);
  const [only] = key;
  if (only === undefined)
    throw new Error(`Table ${table} has no primary key; MySQL cannot return the stored row`);
  // An omitted AUTO_INCREMENT key is the only value the database picks that the caller never sees.
  const where = key.map((name) => (name in values ? values[name] : result.insertId));
  const [rows] = await client.query<RowDataPacket[]>(
    `SELECT * FROM ${quote(table)} WHERE ${key.map((name) => `${quote(name)} = ?`).join(' AND ')}`,
    where.map(bind),
  );
  return rows[0];
}

/** Everything MySQL provides to Tinfra: connection, catalog, statements and isolation. */
const spec: IsolatingSpec<Connection> = {
  name: 'mysql',
  dialect: mysqlDialect,
  connect: (outputs, { signal }) => connect(outputs, signal),
  close: (client) => client.end(),
  async query(client, { text, values }) {
    // `query`, not `execute`: a prepared `LIMIT ?` rejects a JavaScript number on MySQL 8.
    const [rows] = await client.query<RowDataPacket[]>(text, values.map(bind));
    return Array.isArray(rows) ? rows : [];
  },
  insert,
  catalog: (client) => readCatalog(client),
  constraint,
  isolation: mysqlIsolationSpec,
};

/** MySQL as a {@link RelationalDriver}: connects with `mysql2` and reads `information_schema`. */
export const mysqlDriver: RelationalDriver = defineRelationalDriver(spec);

/**
 * Gives each test or test file its own MySQL database, copied from a template that Tinfra migrates
 * once per session; see `Resource.isolation`.
 *
 * @param command - The migration command to run on the template, if the project declared one.
 * @returns The isolation port of a MySQL resource.
 * @remarks Needs MySQL 8 or later and an account that may create databases.
 */
export const mysqlIsolation = (command?: readonly string[]): Isolation =>
  relationalIsolation(spec, command);
