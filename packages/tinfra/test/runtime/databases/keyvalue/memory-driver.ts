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

/** A driver over a Map: the second implementation that proves the key-value port. */
export function memoryKeyValueDriver(store = new Map<string, Entry>()) {
  const bus = memoryBus();
  const log = { connects: 0, closes: 0, failWith: undefined as Error | undefined };
  const live = (key: string) => {
    const entry = store.get(key);
    if (entry?.expiresAt !== undefined && entry.expiresAt <= Date.now()) store.delete(key);
    return store.get(key);
  };
  const driver: KeyValueDriver = {
    async connect(_outputs, { signal }) {
      signal.throwIfAborted();
      if (log.failWith) throw log.failWith;
      log.connects += 1;
      let open = true;
      const connection: KeyValueConnection = {
        get: async (key) => live(key)?.value,
        async set(key, value, { ttlSeconds }) {
          store.set(key, {
            value,
            expiresAt: ttlSeconds === undefined ? undefined : Date.now() + ttlSeconds * 1000,
          });
        },
        delete: async (key) => live(key) !== undefined && store.delete(key),
        exists: async (key) => live(key) !== undefined,
        scan: async (pattern) =>
          [...store.keys()].filter((key) => live(key) !== undefined && glob(pattern).test(key)),
        ...bus,
        async ttl(key) {
          const entry = live(key);
          return entry?.expiresAt === undefined
            ? undefined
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
