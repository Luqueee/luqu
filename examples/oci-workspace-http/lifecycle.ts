import { Effect } from 'effect';
import type { WorkspaceLease } from '@nestlet/client';

export const readyMs = 30_000;
const operationMs = 3_000;
const intervalMs = 500;

export function ready(lease: WorkspaceLease, path: string) {
  const failure = Effect.tryPromise({ try: () => lease.failed, catch: (error) => error });
  const probe = Effect.gen(function* () {
    const address = yield* Effect.tryPromise({
      try: (signal) => lease.ready({ signal }),
      catch: (error) => error,
    });
    if (
      address.host !== '127.0.0.1' ||
      !Number.isInteger(address.port) ||
      address.port < 1 ||
      address.port > 65535
    )
      return yield* Effect.fail(new Error('Workspace returned an invalid loopback endpoint'));
    const url = `http://127.0.0.1:${address.port}`;
    while (true) {
      const available = yield* Effect.tryPromise({
        try: async (signal) => {
          const response = await fetch(`${url}${path}`, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(operationMs)]),
            redirect: 'manual',
          });
          await response.body?.cancel();
          return response.status >= 200 && response.status < 300;
        },
        catch: (error) => error,
      }).pipe(Effect.catch(() => Effect.succeed(false)));
      if (available) return url;
      yield* Effect.sleep(intervalMs);
    }
  });
  return Effect.raceFirst(probe, failure).pipe(
    Effect.timeoutOrElse({
      duration: readyMs,
      orElse: () => Effect.fail(new DOMException('Workspace readiness timed out', 'TimeoutError')),
    }),
  );
}
