import type { KeyValueConnection, KeyValueDriver } from '../driver';
import { openSubscription } from '../subscription';
import type { KeyValueDriverSpec } from './model';

/** The publish/subscribe commands of a technology that has them. */
function pubsub<Conn>(
  spec: KeyValueDriverSpec<Conn>,
  native: Conn,
): Pick<KeyValueConnection, 'publish' | 'channels' | 'subscribe'> {
  const { publish, channels, subscribe } = spec;
  return {
    ...(publish && {
      publish: (channel: string, message: string) => publish(native, channel, message),
    }),
    ...(channels && { channels: (pattern: string) => channels(native, pattern) }),
    ...(subscribe && {
      subscribe: (names: readonly string[]) =>
        openSubscription((onMessage) => subscribe(native, names, onMessage)),
    }),
  };
}

/**
 * Turns the spec of a technology into the driver the client uses.
 *
 * @typeParam Conn - The native connection of the technology.
 * @param spec - What the technology provides.
 * @returns A driver whose connections delegate to the spec and close once.
 */
export function defineKeyValueDriver<Conn>(spec: KeyValueDriverSpec<Conn>): KeyValueDriver {
  const { select } = spec;
  return {
    async connect(outputs, options) {
      const native = await spec.connect(outputs, options);
      let closed = false;
      const connection: KeyValueConnection = {
        get: (key) => spec.get(native, key),
        set: (key, value, set) => spec.set(native, key, value, set),
        delete: (key) => spec.delete(native, key),
        exists: (key) => spec.exists(native, key),
        scan: (pattern, limit) => spec.scan(native, pattern, limit),
        ttl: (key) => spec.ttl(native, key),
        ...(select && { select: (database: number) => select(native, database) }),
        ...pubsub(spec, native),
        async [Symbol.asyncDispose]() {
          if (closed) return;
          closed = true;
          await spec.close(native);
        },
      };
      return connection;
    },
  };
}
