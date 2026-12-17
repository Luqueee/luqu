import type { ChannelMessage } from '../../../../src/runtime/databases';
import type { KeyValueConnection, KeyValueDriver } from '../../../../src/runtime';
import { openSubscription } from '../../../../src/runtime/databases/keyvalue/subscription';

type Entry = { value: string; expiresAt: number | undefined };

const glob = (pattern: string) =>
  new RegExp(
    `^${pattern
      .replaceAll(/[.+^${}()|[\]\\]/g, '\\$&')
      .replaceAll('*', '.*')
      .replaceAll('?', '.')}$`,
    's',
  );

type Listener = { pattern: string; send: (message: ChannelMessage) => void };

/** Publish/subscribe shared by every connection of one memory store. */
function memoryBus(): Required<Pick<KeyValueConnection, 'publish' | 'channels' | 'subscribe'>> {
  const listeners = new Set<Listener>();
  return {
    publish: async (channel, message) => {
      const matching = [...listeners].filter((item) => glob(item.pattern).test(channel));
      for (const item of matching) item.send({ channel, message });
      return matching.length;
    },
    channels: async (pattern) => [
      ...new Set(
        [...listeners]
          .map((item) => item.pattern)
          .filter((name) => !/[*?]/.test(name) && glob(pattern).test(name)),
      ),
    ],
    subscribe: (names) =>
      openSubscription(async (onMessage) => {
        const mine = names.map((pattern) => ({ pattern, send: onMessage }));
        for (const item of mine) listeners.add(item);
        return {
          close: async () => {
            for (const item of mine) listeners.delete(item);
          },
        };
      }),
  };
}

/** The database one connection acts on: 0 until it selects another, 0..8 existing. */
function view(store: Map<string, Entry>, databases: Map<number, Map<string, Entry>>) {
  let selected = store;
  const current = () => selected;
  return {
    current,
    live: (key: string) => {
      const entry = selected.get(key);
      if (entry?.expiresAt !== undefined && entry.expiresAt <= Date.now()) selected.delete(key);
      return selected.get(key);
    },
    select: async (database: number) => {
      if (database > 8) throw new Error('ERR DB index is out of range');
      selected =
        databases.get(database) ?? databases.set(database, new Map()).get(database) ?? store;
    },
  };
}

/**
 * A driver over Maps: the second implementation that proves the key-value port. `store` is
 * database 0; `numbered: false` makes a store without numbered databases, and 0..8 exist otherwise.
 */
export function memoryKeyValueDriver(store = new Map<string, Entry>(), numbered = true) {
  const bus = memoryBus();
  const log = { connects: 0, closes: 0, failWith: undefined as Error | undefined };
  const databases = new Map<number, Map<string, Entry>>([[0, store]]);
  const driver: KeyValueDriver = {
    async connect(_outputs, { signal }) {
      signal.throwIfAborted();
      if (log.failWith) throw log.failWith;
      log.connects += 1;
      let open = true;
      const { live, current, select } = view(store, databases);
      const connection: KeyValueConnection = {
        ...(numbered && { select }),
        get: async (key) => live(key)?.value,
        async set(key, value, { ttlSeconds }) {
          current().set(key, {
            value,
            expiresAt: ttlSeconds === undefined ? undefined : Date.now() + ttlSeconds * 1000,
          });
        },
        delete: async (key) => live(key) !== undefined && current().delete(key),
        exists: async (key) => live(key) !== undefined,
        scan: async (pattern, limit) =>
          [...current().keys()]
            .filter((key) => live(key) !== undefined && glob(pattern).test(key))
            .slice(0, limit),
        ...bus,
        async ttl(key) {
          const entry = live(key);
          if (!entry) return -2;
          return entry.expiresAt === undefined
            ? -1
            : Math.max(1, Math.ceil((entry.expiresAt - Date.now()) / 1000));
        },
        async [Symbol.asyncDispose]() {
          if (!open) return;
          open = false;
          log.closes += 1;
        },
      };
      return connection;
    },
  };
  return { driver, log, store };
}
