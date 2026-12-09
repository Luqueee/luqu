import { Effect, Exit, Scope } from 'effect';
import type { CloseOptions } from '../../types';
import { attempt, SessionError } from './effect';

export interface Lifetime {
  readonly scope: Scope.Closeable;
  readonly errors: unknown[];
  /** Set when the scope closes as failed. */
  failed?: CloseOptions;
}

export function own<A>(
  lifetime: Lifetime,
  acquireValue: Effect.Effect<A, SessionError>,
  release: (value: A) => void | Promise<void>,
  interruptible = false,
) {
  return Scope.provide(
    Effect.acquireRelease(
      acquireValue,
      (value) =>
        attempt(async () => release(value)).pipe(
          Effect.catch((error) =>
            Effect.sync(() => {
              lifetime.errors.push(error.cause);
            }),
          ),
        ),
      { interruptible },
    ),
    lifetime.scope,
  );
}

export function closeLifetime(lifetime: Lifetime) {
  return Effect.gen(function* () {
    yield* Scope.close(lifetime.scope, Exit.void);
    if (lifetime.errors.length === 1)
      return yield* Effect.fail(new SessionError({ cause: lifetime.errors[0] }));
    if (lifetime.errors.length > 1)
      return yield* Effect.fail(
        new SessionError({
          cause: new AggregateError(lifetime.errors, 'Several cleanups failed'),
        }),
      );
    return undefined;
  });
}
