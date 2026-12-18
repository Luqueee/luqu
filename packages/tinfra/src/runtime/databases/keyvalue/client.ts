import { Effect, Exit, Scope } from 'effect';
import type { KeyValueClient } from './model';
import type { Subscription } from './driver';
import { pubsubCommands } from './pubsub';
import type { DatabaseFailure } from '../relational/errors';
import { attempt, open, refuse, settle } from '../relational/open';
import type { KeyValueDriver } from './driver';

const checkKey = (key: unknown) =>
  typeof key === 'string' && key.length > 0
    ? Effect.void
    : refuse('A key must be a non-empty string');
const checkValue = (value: unknown) =>
  typeof value === 'string' ? Effect.void : refuse('A value must be a string');
const checkPattern = (pattern: unknown) =>
  typeof pattern === 'string' ? Effect.void : refuse('A pattern must be a string');
const checkTtl = (ttl: unknown) =>
  ttl === undefined || (typeof ttl === 'number' && Number.isInteger(ttl) && ttl >= 1)
    ? Effect.void
    : refuse('ttlSeconds must be a whole number of at least 1');

const defaultKeysLimit = 1000;
const checkLimit = (limit: unknown) =>
  typeof limit === 'number' && Number.isInteger(limit) && limit >= 1
    ? Effect.void
    : refuse('limit must be a whole number of at least 1');
const checkPartial = (partial: unknown) =>
  typeof partial === 'boolean' ? Effect.void : refuse('partial must be a boolean');
const checkDatabase = (database: unknown) =>
  typeof database === 'number' && Number.isInteger(database) && database >= 0
    ? Effect.void
    : refuse('A database must be a whole number of at least 0');

type Connection = Awaited<ReturnType<KeyValueDriver['connect']>>;

/** The commands that read keys without their values. */
function lookups(connection: Connection): Pick<KeyValueClient, 'keys' | 'ttl'> {
  return {
    keys: async (pattern = '*', options = {}) => {
      const { limit = defaultKeysLimit, partial = false } = options;
      // One key more than `limit` is read, only to know whether the result was cut.
      const found = await settle(
        Effect.gen(function* () {
          yield* checkPattern(pattern);
          yield* checkLimit(limit);
          yield* checkPartial(partial);
          return yield* attempt(() => connection.scan(pattern, limit + 1));
        }),
      );
      if (found.length <= limit) return found;
      if (partial) return found.slice(0, limit);
      throw Object.assign(
        new Error(
          `More than ${limit} keys match '${pattern}'; narrow the pattern, raise limit or pass partial: true`,
        ),
        { code: 'keys_truncated' },
      );
    },
    // The driver reports the server's -1 (no lifetime) and -2 (no key); the client owns the meaning.
    ttl: (key) =>
      settle(
        Effect.gen(function* () {
          yield* checkKey(key);
          const left = yield* attempt(() => connection.ttl(key));
          return left === -2 ? undefined : left === -1 ? null : left;
        }),
      ),
  };
}

/** The commands of the client over one connection; every argument is checked before the driver. */
function commands(
  connection: Connection,
  subscriptions: Set<Subscription>,
): Omit<KeyValueClient, typeof Symbol.asyncDispose | 'database'> {
  return {
    get: (key) =>
      settle(
        Effect.gen(function* () {
          yield* checkKey(key);
          return yield* attempt(() => connection.get(key));
        }),
      ),
    set: (key, value, options = {}) =>
      settle(
        Effect.gen(function* () {
          yield* checkKey(key);
          yield* checkValue(value);
          yield* checkTtl(options.ttlSeconds);
          yield* attempt(() => connection.set(key, value, options));
        }),
      ),
    delete: (key) =>
      settle(
        Effect.gen(function* () {
          yield* checkKey(key);
          return yield* attempt(() => connection.delete(key));
        }),
      ),
    exists: (key) =>
      settle(
        Effect.gen(function* () {
          yield* checkKey(key);
          return yield* attempt(() => connection.exists(key));
        }),
      ),
    ...pubsubCommands(connection, subscriptions),
    ...lookups(connection),
    count: (pattern = '*') =>
      settle(
        Effect.gen(function* () {
          yield* checkPattern(pattern);
          return (yield* attempt(() => connection.scan(pattern))).length;
        }),
      ),
  };
}

/**
 * Opens typed access to a key-value store through its driver.
 *
 * @param driver - The technology of the store.
 * @param outputs - The outputs of the acquired resource, such as `url`.
 * @returns A connected client; disposing it closes the connection.
 * @throws If the driver cannot connect; the message is the driver's.
 * @remarks Keys, values, patterns, limits, database numbers and lifetimes are checked here, before
 * the driver is called.
 */
export function keyValueClient(
  driver: KeyValueDriver,
  outputs: Readonly<Record<string, string>>,
): Promise<KeyValueClient> {
  return connectClient(driver, outputs);
}

/** Makes the connection act on `database`; on failure it closes the scope so no connection stays open. */
async function selectDatabase(connection: Connection, scope: Scope.Closeable, database: number) {
  try {
    await settle(
      connection.select
        ? attempt(() => connection.select?.(database) ?? Promise.resolve())
        : refuse('This store has no numbered databases'),
    );
  } catch (error) {
    await settle(Scope.close(scope, Exit.void));
    throw error;
  }
}

/** A derived client and how many `database(n)` handles still hold it. */
interface Shared {
  readonly client: Promise<KeyValueClient>;
  holders: number;
}

/** One caller's handle on a shared derived client: disposing it closes the connection only if no one else holds it. */
function holder(client: KeyValueClient, shared: Shared): KeyValueClient {
  let released = false;
  return {
    ...client,
    async [Symbol.asyncDispose]() {
      if (released) return;
      released = true;
      shared.holders -= 1;
      if (shared.holders === 0) await client[Symbol.asyncDispose]();
    },
  };
}

/**
 * The `database(n)` clients of one client: one connection per number while anyone holds it. Each
 * call gets its own handle, and the connection closes when the last handle is disposed.
 */
function derivedDatabases(driver: KeyValueDriver, outputs: Readonly<Record<string, string>>) {
  const derived = new Map<number, Shared>();
  return {
    open: async (next: number): Promise<KeyValueClient> => {
      await settle(checkDatabase(next));
      let shared = derived.get(next);
      if (!shared) {
        const opened: Shared = {
          client: connectClient(driver, outputs, next, () => derived.delete(next)),
          holders: 0,
        };
        derived.set(next, opened);
        opened.client.catch(() => derived.delete(next));
        shared = opened;
      }
      shared.holders += 1;
      return holder(await shared.client, shared);
    },
    async closeAll() {
      for (const { client } of derived.values())
        await client.then(
          (child) => child[Symbol.asyncDispose](),
          () => undefined,
        );
    },
  };
}

/** One client over its own connection; with `database`, that connection acts on that logical database. */
async function connectClient(
  driver: KeyValueDriver,
  outputs: Readonly<Record<string, string>>,
  database?: number,
  released?: () => void,
): Promise<KeyValueClient> {
  const scope = Effect.runSync(Scope.make());
  const failures: DatabaseFailure[] = [];
  const connection = await settle(
    Scope.provide(
      open(driver, outputs, new AbortController().signal, (error) => failures.push(error)),
      scope,
    ),
  );
  let disposed = false;
  const subscriptions = new Set<Subscription>();
  const derived = derivedDatabases(driver, outputs);
  if (database !== undefined) await selectDatabase(connection, scope, database);
  return {
    ...commands(connection, subscriptions),
    database: derived.open,
    async [Symbol.asyncDispose]() {
      if (disposed) return;
      disposed = true;
      released?.();
      await derived.closeAll();
      for (const subscription of subscriptions) await subscription[Symbol.asyncDispose]();
      await settle(Scope.close(scope, Exit.void));
      const [failure] = failures;
      if (failure) throw failure;
    },
  };
}
