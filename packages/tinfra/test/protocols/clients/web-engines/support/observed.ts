import { expect } from 'vitest';
import type { RequestLog } from '../../../../../src/protocols/clients/web/observation';

export async function waitForObserved(
  log: RequestLog,
  paths: readonly string[],
  pageError?: string,
): Promise<void> {
  const observed = expect.poll(
    () => {
      const events = log.events();
      return (
        paths.every((path) => {
          const request = events.find(
            (event) => event.kind === 'request' && new URL(event.url).pathname === path,
          );
          return (
            request?.kind === 'request' &&
            events.some((event) => event.kind === 'response' && event.id === request.id)
          );
        }) &&
        (!pageError ||
          events.some((event) => event.kind === 'pageerror' && event.message.includes(pageError)))
      );
    },
    { timeout: 20_000 },
  );
  try {
    await observed.toBe(true);
  } catch (error) {
    // The observed events say which request or response never arrived.
    const events = log.events().map(({ kind, ...rest }) => ({ kind, ...rest }));
    throw new Error(
      `Observed events when waiting for ${paths.join(', ')}:\n${JSON.stringify(events, null, 2)}`,
      {
        cause: error,
      },
    );
  }
}
