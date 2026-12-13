/** The options of a write. */
export interface SetOptions {
  /** The key expires after this many seconds; a whole number of at least 1. */
  readonly ttlSeconds?: number;
}

/** One open connection to a key-value store; disposing it closes the connection. */
export interface KeyValueConnection extends AsyncDisposable {
  /** The value of a key, or `undefined` when there is none. */
  get(key: string): Promise<string | undefined>;
  /** Stores a value, replacing any previous one and its lifetime. */
  set(key: string, value: string, options: SetOptions): Promise<void>;
  /** Removes a key; `true` when it existed. */
  delete(key: string): Promise<boolean>;
  /** Whether a key exists. */
  exists(key: string): Promise<boolean>;
  /** Every key that matches a glob pattern (`*` and `?`). */
  scan(pattern: string): Promise<readonly string[]>;
  /** The seconds left of a key, or `undefined` when it has no lifetime or does not exist. */
  ttl(key: string): Promise<number | undefined>;
}

/**
 * How Tinfra talks to one key-value store. A technology is a value that implements this port; the
 * client imports no technology, so a driver can live outside this repository.
 */
export interface KeyValueDriver {
  /**
   * Opens a connection to a running store.
   *
   * @param outputs - The outputs of the acquired resource, such as `url`.
   * @param options - `signal` aborts the connection attempt.
   * @returns The connection; the caller disposes it.
   * @throws With a message that never includes the connection URL or credentials.
   */
  connect(
    outputs: Readonly<Record<string, string>>,
    options: { readonly signal: AbortSignal },
  ): Promise<KeyValueConnection>;
}
