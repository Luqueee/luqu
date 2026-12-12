import type { KeyValueConnection, KeyValueDriver } from '../driver';
import type { KeyValueDriverSpec } from './model';

/**
 * Turns the spec of a technology into the driver the client uses.
 *
 * @typeParam Conn - The native connection of the technology.
 * @param spec - What the technology provides.
 * @returns A driver whose connections delegate to the spec and close once.
 */
export function defineKeyValueDriver<Conn>(spec: KeyValueDriverSpec<Conn>): KeyValueDriver {
  return {
    async connect(outputs, options) {
      const native = await spec.connect(outputs, options);
      let closed = false;
      const connection: KeyValueConnection = {
        get: (key) => spec.get(native, key),
        set: (key, value, set) => spec.set(native, key, value, set),
        delete: (key) => spec.delete(native, key),
        exists: (key) => spec.exists(native, key),
        scan: (pattern) => spec.scan(native, pattern),
        ttl: (key) => spec.ttl(native, key),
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
