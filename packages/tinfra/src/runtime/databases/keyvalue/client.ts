import { Effect, Exit, Scope } from 'effect';
import type { KeyValueClient } from '../model';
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

type Connection = Awaited<ReturnType<KeyValueDriver['connect']>>;

/** The commands of the client over one connection; every argument is checked before the driver. */
function commands(
  connection: Connection,
  subscriptions: Set<Subscription>,
): Omit<KeyValueClient, typeof Symbol.asyncDispose> {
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
 * @remarks Keys, values, patterns and lifetimes are checked here, before the driver is called.
 */
export async function keyValueClient(
  driver: KeyValueDriver,
  outputs: Readonly<Record<string, string>>,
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
  return {
    ...commands(connection, subscriptions),
    async [Symbol.asyncDispose]() {
      if (disposed) return;
      disposed = true;
      for (const subscription of subscriptions) await subscription[Symbol.asyncDispose]();
      await settle(Scope.close(scope, Exit.void));
      const [failure] = failures;
      if (failure) throw failure;
    },
  };
}
