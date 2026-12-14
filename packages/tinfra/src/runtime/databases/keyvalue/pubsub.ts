import { Effect } from 'effect';
import type { KeyValueClient } from '../model';
import { attempt, refuse, settle } from '../relational/open';
import type { KeyValueConnection, Subscription } from './driver';

const unsupported = () => refuse('This store does not support publish/subscribe');
const checkChannel = (channel: unknown) =>
  typeof channel === 'string' && channel.length > 0
    ? Effect.void
    : refuse('A channel must be a non-empty string');
const checkMessage = (message: unknown) =>
  typeof message === 'string' ? Effect.void : refuse('A message must be a string');
const checkPattern = (pattern: unknown) =>
  typeof pattern === 'string' ? Effect.void : refuse('A pattern must be a string');
const checkChannels = (channels: unknown) =>
  Array.isArray(channels) && channels.length > 0
    ? Effect.forEach(channels, checkChannel)
    : refuse('Subscribe to at least one channel');

/**
 * The publish/subscribe commands of the client over one connection; every argument is checked
 * before the driver, and a store without them fails with a message that says so.
 *
 * @param connection - The driver connection; its publish/subscribe commands are optional.
 * @param subscriptions - Where opened subscriptions are kept, so disposing the client ends them.
 */
export function pubsubCommands(
  connection: KeyValueConnection,
  subscriptions: Set<Subscription>,
): Pick<KeyValueClient, 'publish' | 'channels' | 'subscribe'> {
  return {
    publish: (channel, message) =>
      settle(
        Effect.gen(function* () {
          yield* checkChannel(channel);
          yield* checkMessage(message);
          if (!connection.publish) return yield* unsupported();
          return yield* attempt(() => connection.publish?.(channel, message) ?? Promise.resolve(0));
        }),
      ),
    channels: (pattern = '*') =>
      settle(
        Effect.gen(function* () {
          yield* checkPattern(pattern);
          if (!connection.channels) return yield* unsupported();
          return yield* attempt(() => connection.channels?.(pattern) ?? Promise.resolve([]));
        }),
      ),
    subscribe: (channels) =>
      settle(
        Effect.gen(function* () {
          yield* checkChannels(channels);
          const open = connection.subscribe;
          if (!open) return yield* unsupported();
          const subscription = yield* attempt(() => open(channels));
          subscriptions.add(subscription);
          return subscription;
        }),
      ),
  };
}
