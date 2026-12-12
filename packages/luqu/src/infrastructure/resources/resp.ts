import type { Ready } from '../../runtime/providers';

/** Options of a server that speaks the Redis protocol (Redis, Valkey, Dragonfly). */
export interface RedisOptions {
  /** Requires this password (`--requirepass`); by default the server is open on 127.0.0.1 for one session. */
  readonly password?: string;
}

/**
 * What the servers of the Redis protocol share: the password, the readiness probe with their own
 * command line client, and the `redis://` URL.
 */
export function respBuild(server: string, cli: string, { password }: RedisOptions = {}) {
  const auth = password === undefined ? [] : ['-a', password, '--no-auth-warning'];
  const login = password === undefined ? '' : `:${encodeURIComponent(password)}@`;
  const ready: Ready = {
    type: 'exec',
    command: [cli, '-h', '127.0.0.1', ...auth, 'ping'],
    timeoutMs: 30_000,
  };
  return {
    ...(password === undefined ? {} : { command: [server, '--requirepass', password] }),
    ready,
    expose: {
      url: ({ host, port }: { host: string; port: number }) => `redis://${login}${host}:${port}`,
    },
  };
}
