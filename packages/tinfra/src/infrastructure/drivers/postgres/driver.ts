import { defineRelationalDriver } from '../../../runtime/databases';
import { relationalIsolation } from '../../../runtime/providers/isolation';
import type { IsolatingSpec, RelationalDriver } from '../../../runtime/databases';
import type { Isolation } from '../../../runtime/resources';
import type { Client } from 'pg';
import { readCatalog } from './catalog';
import { postgresDialect } from './dialect';
import { constraint, refused } from './errors';
import { postgresIsolationSpec } from './isolation';
import { loadPostgres } from './loader';

const closeQuietly = (client: Client) => client.end().catch(() => undefined);

/** Everything PostgreSQL provides to Tinfra: connection, catalog, statements and isolation. */
const spec: IsolatingSpec<Client> = {
  name: 'postgres',
  dialect: postgresDialect,
  async connect(outputs, { signal }) {
    const Client = await loadPostgres();
    const client = new Client({ connectionString: outputs['url'] });
    const connecting = client.connect();
    connecting.catch(() => undefined);
    const cancelled = new Promise<never>((_, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
    );
    try {
      signal.throwIfAborted();
      await Promise.race([connecting, cancelled]);
    } catch {
      await closeQuietly(client);
      throw refused();
    }
    return client;
  },
  close: (client) => client.end(),
  async query(client, { text, values }) {
    return (await client.query<Record<string, unknown>>(text, [...values])).rows;
  },
  catalog: (client) => readCatalog(client, 'public'),
  constraint,
  isolation: postgresIsolationSpec,
};

/** PostgreSQL as a {@link RelationalDriver}: connects with `pg` and reads `information_schema`. */
export const postgresDriver: RelationalDriver = defineRelationalDriver(spec);

/**
 * Gives each test or test file its own PostgreSQL database, copied from a template that Tinfra
 * migrates once per session; see `Resource.isolation`.
 *
 * @param command - The migration command to run on the template, if the project declared one.
 * @returns The isolation port of a PostgreSQL resource.
 * @remarks Needs PostgreSQL 13 or later and a role that may create databases.
 */
export const postgresIsolation = (command?: readonly string[]): Isolation =>
  relationalIsolation(spec, command);
