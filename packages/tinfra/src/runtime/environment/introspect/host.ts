import { Effect, Result } from 'effect';
import type { SchemaSource } from '../../databases';
import { runIntrospection } from './run';
import type { IntrospectOptions, IntrospectResult } from './run';

/** What introspection needs from the host that acquired the resources. */
export interface Hosted {
  readonly outputs: Readonly<Record<string, Readonly<Record<string, string>>>>;
  close(): Promise<void>;
}

/** Opens a host, introspects one resource with its outputs and always closes the host. */
export async function introspectWithHost(
  source: SchemaSource,
  target: { readonly name: string } & IntrospectOptions,
  open: () => Promise<Hosted>,
): Promise<IntrospectResult> {
  let cleanupError: unknown;
  let cleanupFailed = false;
  const program = Effect.scoped(
    Effect.gen(function* () {
      const host = yield* Effect.acquireRelease(
        Effect.tryPromise({ try: open, catch: (error) => error }),
        (owned) =>
          Effect.tryPromise({ try: () => owned.close(), catch: (error) => error }).pipe(
            Effect.catch((error) =>
              Effect.sync(() => {
                cleanupFailed = true;
                cleanupError = error;
              }),
            ),
          ),
      );
      return yield* Effect.uninterruptible(
        Effect.tryPromise({
          try: () => runIntrospection(source, host.outputs[target.name] ?? {}, target),
          catch: (error) => error,
        }),
      );
    }),
  );
  const result = await Effect.runPromise(
    Effect.result(program),
    target.signal ? { signal: target.signal } : undefined,
  );
  if (cleanupFailed) {
    if (Result.isFailure(result)) throw new SuppressedError(cleanupError, result.failure);
    throw cleanupError;
  }
  if (Result.isFailure(result)) throw result.failure;
  return result.success;
}
