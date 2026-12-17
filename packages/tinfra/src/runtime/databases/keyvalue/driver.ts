/** The options of a write. */
export interface SetOptions {
  /** The key expires after this many seconds; a whole number of at least 1. */
  readonly ttlSeconds?: number;
}

/** One message received on a channel. */
export interface ChannelMessage {
  /** The channel it was published to. */
  readonly channel: string;
  readonly message: string;
}

/**
 * Messages from the channels of a subscription, read with `for await`. Iterate it once; disposing it
 * ends the iteration and releases its connection.
 */
export interface Subscription extends AsyncIterable<ChannelMessage>, AsyncDisposable {}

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
  /** The keys that match a glob pattern (`*` and `?`): every one, or the first `limit` when given. */
  scan(pattern: string, limit?: number): Promise<readonly string[]>;
  /** The seconds left of a key; `-1` when it exists without a lifetime and `-2` when it does not exist. */
  ttl(key: string): Promise<number>;
  /**
   * Makes the commands of this connection act on numbered logical database `database`. Absent when
   * the store has no numbered databases.
   *
   * @throws If the store refuses the number; the message never includes the URL or credentials.
   */
  select?(database: number): Promise<void>;
  /** Publishes a message; resolves with how many subscribers received it. Absent when the store has no publish/subscribe. */
  publish?(channel: string, message: string): Promise<number>;
  /** The active channels that match a glob pattern. Absent when the store has no publish/subscribe. */
  channels?(pattern: string): Promise<readonly string[]>;
  /**
   * Subscribes to channels or glob patterns; resolves once the store confirms, so a message
   * published next is delivered. Absent when the store has no publish/subscribe.
   */
  subscribe?: (channels: readonly string[]) => Promise<Subscription>;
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
