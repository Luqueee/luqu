import type { ChannelMessage, Subscription } from './driver';

/** Messages kept for a reader that is slower than the publisher; past it the read fails instead of growing without bound. */
const limit = 10_000;

/**
 * Builds a {@link Subscription} over a push-style source: the source calls `onMessage`, the reader
 * pulls with `for await`.
 *
 * @param start - Starts the source and resolves once it is confirmed; `close` releases it.
 * @returns A subscription that closes its source once, however often it is disposed.
 * @throws With the error of `start`.
 */
export async function openSubscription(
  start: (
    onMessage: (message: ChannelMessage) => void,
  ) => Promise<{ readonly close: () => Promise<void> }>,
): Promise<Subscription> {
  const queue: ChannelMessage[] = [];
  let wake: (() => void) | undefined;
  let ended = false;
  let overflowed = false;
  let iterated = false;
  const source = await start((message) => {
    if (ended) return;
    if (queue.length >= limit) overflowed = true;
    else queue.push(message);
    wake?.();
  });
  let closing: Promise<void> | undefined;
  const dispose = () => {
    ended = true;
    wake?.();
    closing ??= source.close();
    return closing;
  };
  return {
    [Symbol.asyncIterator]() {
      if (iterated) throw new TypeError('A subscription can be iterated once');
      iterated = true;
      return {
        async next(): Promise<IteratorResult<ChannelMessage>> {
          for (;;) {
            if (overflowed)
              throw new Error(`Subscription buffer exceeded ${String(limit)} messages`);
            const message = queue.shift();
            if (message) return { done: false, value: message };
            if (ended) return { done: true, value: undefined };
            await new Promise<void>((resolve) => (wake = resolve));
          }
        },
        async return() {
          await dispose();
          return { done: true, value: undefined };
        },
      };
    },
    [Symbol.asyncDispose]: dispose,
  };
}
