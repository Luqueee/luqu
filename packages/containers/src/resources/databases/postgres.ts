import { introspectPostgres, postgresClient, postgresIsolation } from '../../drivers';
import { defineContainerResource } from '../define';

/** Options specific to PostgreSQL. */
export interface PostgresOptions {
  /** Defaults to `app`. */
  readonly database?: string;
  /** Defaults to `postgres`. */
  readonly user?: string;
  /** Defaults to `luqu`: the container only listens on 127.0.0.1 and lives for one session. */
  readonly password?: string;
  /** Command applying migrations on the host with the connection URL in `DATABASE_URL`. */
  readonly migrate?: readonly string[];
}

/**
 * A PostgreSQL server in a container, ready when it accepts TCP connections.
 *
 * @remarks Needs the `containers` capability. Data lives and dies with the session. Migrations
 * run only during explicit introspection, not when starting the resource.
 *
 * @param options - Database credentials, migration command and common container overrides.
 * @returns A resource with the outputs `url` (credentials are URL-encoded), `host`, `port` and `address`.
 * @throws If container options are invalid.
 * @example
 * ```ts
 * const lq = luqu.use(docker()).bind('db', postgres({ image: 'postgres:16', database: 'shop' }));
 * await using env = await lq.start(['db']);
 * env.db.url; // postgres://postgres:luqu@127.0.0.1:49153/shop
 * ```
 */
export const postgres = defineContainerResource({
  name: 'postgres',
  defaultImage: 'postgres:17',
  defaultPort: 5432,
  outputs: ['url'],
  introspect: introspectPostgres,
  client: postgresClient,
  isolation: postgresIsolation,
  build: (options: PostgresOptions = {}) => {
    const { database = 'app', user = 'postgres', password = 'luqu' } = options;
    const [u, p, d] = [user, password, database].map(encodeURIComponent);
    return {
      env: { POSTGRES_USER: user, POSTGRES_PASSWORD: password, POSTGRES_DB: database },
      ...(options.migrate === undefined ? {} : { migrate: options.migrate }),
      // -h forces TCP: the temporary server of the image's init phase only listens on a socket.
      ready: {
        type: 'exec',
        command: ['pg_isready', '-h', '127.0.0.1', '-U', user, '-d', database],
        timeoutMs: 60_000,
      },
      expose: { url: ({ host, port }) => `postgres://${u}:${p}@${host}:${port}/${d}` },
    };
  },
});
