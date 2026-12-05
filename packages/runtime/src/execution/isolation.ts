import { Effect } from 'effect';
import type { Resource } from '../resources';

interface Context<E> {
  readonly session: string;
  readonly signal: AbortSignal;
  readonly releaseSignal: () => AbortSignal;
  readonly failure: (phase: 'ready' | 'release', cause: unknown) => E;
  readonly collect: (error: E) => void;
}

/**
 * Prepares a resource for isolation once per session and removes the preparation, and any copy
 * left, when the session scope closes. Resources that are not isolated keep their outputs.
 */
export function prepareIsolated<E>(
  resource: Resource,
  outputs: Readonly<Record<string, string>>,
  context: Context<E>,
) {
  const { isolation } = resource;
  if (!isolation || resource.isolate === undefined) return Effect.succeed(outputs);
  return Effect.acquireRelease(
    Effect.tryPromise({
      try: () => isolation.prepare(outputs, { session: context.session, signal: context.signal }),
      catch: (cause) => context.failure('ready', cause),
    }),
    (prepared) =>
      Effect.tryPromise({
        try: () => prepared.release({ signal: context.releaseSignal() }),
        catch: (cause) => context.failure('release', cause),
      }).pipe(Effect.catch((error) => Effect.sync(() => context.collect(error)))),
  ).pipe(Effect.map((prepared) => prepared.outputs));
}
