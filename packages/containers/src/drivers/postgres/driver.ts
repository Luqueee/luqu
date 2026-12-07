import { Effect } from 'effect';
import type { RelationalConnection, RelationalDriver } from '@luqu/runtime';
import type { Client } from 'pg';
import { readCatalog } from './catalog';
import { openClient, settle } from './admin';
import { countQuery, insertQuery, selectQuery } from './statements';

function connection(client: Client): RelationalConnection {
  let closed = false;
  return {
    catalog: () => readCatalog(client, 'public'),
    async select(statement) {
      const { sql, values } = selectQuery(statement);
      return (await client.query<Record<string, unknown>>(sql, values)).rows;
    },
    async count(statement) {
      const { sql, values } = countQuery(statement);
      const count = (await client.query<{ count: number }>(sql, values)).rows[0]?.count;
      if (count === undefined) throw new Error(`Count failed for table ${statement.table}`);
      return count;
    },
    async insert(statement) {
      const { sql, values } = insertQuery(statement);
      return (await client.query<Record<string, unknown>>(sql, values)).rows[0];
    },
    async [Symbol.asyncDispose]() {
      if (closed) return;
      closed = true;
      await client.end();
    },
  };
}

const connecting = (outputs: Readonly<Record<string, string>>) =>
  openClient(outputs['url']).pipe(Effect.map(connection));

/** PostgreSQL as a {@link RelationalDriver}: connects with `pg` and reads `information_schema`. */
export const postgresDriver: RelationalDriver = {
  async connect(outputs, { signal }) {
    return settle(connecting(outputs), signal);
  },
};
