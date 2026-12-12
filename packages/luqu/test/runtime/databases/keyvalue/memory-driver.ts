import type { KeyValueConnection, KeyValueDriver } from '../../../../src/runtime';

type Entry = { value: string; expiresAt: number | undefined };

const glob = (pattern: string) =>
  new RegExp(
    `^${pattern
      .replaceAll(/[.+^${}()|[\]\\]/g, '\\$&')
      .replaceAll('*', '.*')
      .replaceAll('?', '.')}$`,
    's',
  );

/** A driver over a Map: the second implementation that proves the key-value port. */
export function memoryKeyValueDriver(store = new Map<string, Entry>()) {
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
