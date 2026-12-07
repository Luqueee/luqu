import { Effect, Result } from 'effect';
import type { RelationalConnection, RelationalDriver } from './driver';
import { DatabaseError } from './errors';

/** Runs a driver call as an Effect that fails with the driver's message and keeps it as `cause`. */
export const attempt = <A>(operation: () => Promise<A>) =>
  Effect.tryPromise({
    try: operation,
    catch: (cause) =>
      new DatabaseError({
        message: cause instanceof Error ? cause.message : 'Database operation failed',
        cause,
      }),
  });

/** Fails with a message that is the caller's own text. */
export const refuse = (message: string) => Effect.fail(new DatabaseError({ message }));

/**
 * Opens a connection that the enclosing scope closes. A failure while closing goes to `report`
 * instead of replacing the error of whatever ran on the connection.
 */
export function open(
  driver: RelationalDriver,
  outputs: Readonly<Record<string, string>>,
  signal: AbortSignal,
  report: (error: DatabaseError) => void,
) {
  return Effect.acquireRelease(
    attempt(() => driver.connect(outputs, { signal })),
    (connection: RelationalConnection) =>
      attempt(async () => {
        await connection[Symbol.asyncDispose]();
      }).pipe(Effect.catch((error) => Effect.sync(() => report(error)))),
  );
}

/** Runs the program at the edge: a failure rejects with its `DatabaseError`, cancellation with the signal. */
export async function settle<A>(
  program: Effect.Effect<A, DatabaseError>,
  signal?: AbortSignal,
): Promise<A> {
  const result = await Effect.runPromise(Effect.result(program), signal ? { signal } : undefined);
  if (Result.isFailure(result)) throw result.failure;
  return result.success;
}
