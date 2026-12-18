import type { Subscription } from './driver';

/**
 * Typed access to the keys of a key-value store, for assertions and fixtures. It offers no command
 * outside this list, no schema and no pipeline.
 *
 * @remarks Disposing it (`await using`, or the scope that built it) closes its connection. Only
 * resources that Tinfra itself starts offer one, so a borrowed store is never written.
 */
export interface KeyValueClient extends AsyncDisposable {
  /**
   * The value of a key.
   *
   * @param key - A non-empty string.
   * @returns The value, or `undefined` when there is none.
   */
  get(key: string): Promise<string | undefined>;
  /**
   * Stores a value, replacing any previous one and its lifetime.
   *
   * @param key - A non-empty string.
   * @param value - A string.
   * @param options - `ttlSeconds` makes the key expire; a whole number of at least 1.
   */
  set(key: string, value: string, options?: { readonly ttlSeconds?: number }): Promise<void>;
  /**
   * Removes a key.
   *
   * @param key - A non-empty string.
   * @returns `true` when the key existed.
   */
  delete(key: string): Promise<boolean>;
  /**
   * Whether a key exists.
   *
   * @param key - A non-empty string.
   */
  exists(key: string): Promise<boolean>;
  /**
   * How many keys match a glob pattern.
   *
   * @param pattern - `*` and `?` wildcards; every key when omitted.
   */
  count(pattern?: string): Promise<number>;
  /**
   * The keys that match a glob pattern (in the store's own order). A result that would be cut at
   * `limit` is an error unless `partial` says a cut is fine.
   *
   * @param pattern - `*` and `?` wildcards; every key when omitted.
   * @param options - `limit` is how many keys may be returned; a whole number of at least 1, 1000
   * by default. `partial: true` returns the first `limit` keys when more match, instead of failing.
   * @returns Every matching key, or with `partial: true` at most `limit` of them.
   * @throws An error with code `keys_truncated` when more than `limit` keys match and
   * `partial` is not `true`; use a narrower pattern, a higher `limit` or `partial: true`.
   */
  keys(
    pattern?: string,
    options?: { readonly limit?: number; readonly partial?: boolean },
  ): Promise<readonly string[]>;
  /**
   * The time left before a key expires.
   *
   * @param key - A non-empty string.
   * @returns The seconds left; `null` when the key exists and never expires; `undefined` when the key does not exist.
   */
  ttl(key: string): Promise<number | null | undefined>;
  /**
   * A client for one of the numbered logical databases of the same store, such as Redis `SELECT`.
   * The commands of the returned client act on that database; this client keeps its own.
   *
   * @param database - A whole number of at least 0; the store decides which ones exist.
   * @returns A client on that database. Calls with the same number share one connection while any
   * of them is open; disposing one releases only that caller, and the connection closes when the
   * last one is disposed (the next call opens a new one). Disposing this client closes them all,
   * so one `await using` covers every database client it made.
   * @throws If the number is invalid, the store refuses it, or the store has no numbered databases.
   */
  database(database: number): Promise<KeyValueClient>;
  /**
   * Publishes a message to a channel.
   *
   * @param channel - A non-empty string.
   * @param message - A string.
   * @returns How many subscribers received it; 0 when nobody listens (the message is not kept).
   * @throws If the store has no publish/subscribe.
   */
  publish(channel: string, message: string): Promise<number>;
  /**
   * The channels somebody is subscribed to that match a glob pattern. Subscribing to a pattern
   * does not create a channel in this list.
   *
   * @param pattern - `*` and `?` wildcards; every channel when omitted.
   * @throws If the store has no publish/subscribe.
   */
  channels(pattern?: string): Promise<readonly string[]>;
  /**
   * Receives the messages of channels or glob patterns. It resolves once the store confirms the
   * subscription, so what is published next is delivered; delivery is at most once.
   *
   * @param channels - Channel names or patterns (`*`, `?`, `[...]`); at least one.
   * @returns Messages to read with `for await`, once. `await using` (or disposing the client) ends it.
   * @throws If the store has no publish/subscribe, or a reader falls 10 000 messages behind.
   */
  subscribe(channels: readonly string[]): Promise<Subscription>;
}

/** How a resource that holds keys offers its {@link KeyValueClient}. */
export interface KeyValueSource {
  /**
   * Opens access to the running resource; see `Tinfra.bind` with `store`.
   *
   * @param outputs - The outputs of the acquired resource, such as `url`.
   * @returns The client; the scope that holds it disposes it.
   */
  client(outputs: Readonly<Record<string, string>>): Promise<KeyValueClient>;
}
