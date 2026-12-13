import { Data, Effect, Result } from 'effect';

export class SessionError extends Data.TaggedError('SessionError')<{ readonly cause: unknown }> {}

export const attempt = <A>(operation: (signal: AbortSignal) => Promise<A>) =>
  Effect.tryPromise({ try: operation, catch: (cause) => new SessionError({ cause }) });

export async function run<A>(
  program: Effect.Effect<A, SessionError>,
  signal?: AbortSignal,
): Promise<A> {
  const result = await Effect.runPromise(Effect.result(program), signal ? { signal } : undefined);
  if (Result.isFailure(result)) throw result.failure.cause;
  return result.success;
}
