import { Cause, Effect, Exit, Scope } from 'effect';
import { attempt } from '../web/driver';

/** Runs an internal Effect at the Promise boundary, preserving cancellation and failures. */
export async function execute<A>(
  effect: Effect.Effect<A, unknown>,
  signal?: AbortSignal,
): Promise<A> {
  signal?.throwIfAborted();
  const result = await Effect.runPromiseExit(effect, signal ? { signal } : undefined);
  if (Exit.isFailure(result)) {
    if (signal?.aborted) throw signal.reason;
    throw Cause.squash(result.cause);
  }
  return result.value;
}

/** Owns a resource in a scope until explicit close or failed acquisition. */
export function own<A>(
  acquire: Effect.Effect<A, unknown>,
  release: (value: A) => Effect.Effect<void, unknown>,
) {
  return Effect.gen(function* () {
    const scope = yield* Scope.make();
    const open = Scope.provide(
      Effect.acquireRelease(acquire, (value) => Effect.orDie(release(value))),
      scope,
    );
    return yield* Effect.gen(function* () {
      const value = yield* open;
      let closing: Promise<void> | undefined;
      return { value, close: () => (closing ??= execute(Scope.close(scope, Exit.void))) };
    }).pipe(
      Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(scope, Exit.void) : Effect.void)),
    );
  });
}

export const closing = (close: () => Promise<void>) => attempt(close);
