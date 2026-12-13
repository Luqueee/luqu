import { Effect, Result } from 'effect';
import type { WorkspaceEndpoint, WorkspaceInstance } from './model';

export const defaultTimeoutMs = 30_000;
const probeTimeoutMs = 3_000;
const intervalMs = 500;

const loopback = ['127.0.0.1', '[::1]'];

/**
 * The origin Tinfra may probe: HTTPS for any host, plain HTTP only for loopback, and nothing that
 * carries a path, query, fragment or credentials. The message omits the URL, which may be secret.
 */
export function endpointOrigin({ url }: WorkspaceEndpoint): string {
  const invalid = new Error('Workspace returned an invalid endpoint');
  if (!URL.canParse(url)) throw invalid;
  const parsed = new URL(url);
  const transport =
    parsed.protocol === 'https:' ||
    (parsed.protocol === 'http:' && loopback.includes(parsed.hostname));
  const bare =
    parsed.pathname === '/' &&
    !parsed.search &&
    !parsed.hash &&
    !parsed.username &&
    !parsed.password;
  if (!transport || !bare) throw invalid;
  return parsed.origin;
}

/** Waits for a 2xx answer at `path`, without following redirects, and returns the origin. */
function answered(instance: WorkspaceInstance, path: string, timeoutMs: number) {
  const failed = instance.failed;
  const failure: Effect.Effect<never, unknown> =
    failed === undefined
      ? Effect.never
      : Effect.tryPromise({ try: () => failed, catch: (error) => error });
  const probe = Effect.gen(function* () {
    const endpoint = yield* Effect.tryPromise({
      try: (signal) => instance.ready({ signal }),
      catch: (error) => error,
    });
    const url = yield* Effect.try({ try: () => endpointOrigin(endpoint), catch: (error) => error });
    while (true) {
      const available = yield* Effect.tryPromise({
        try: async (signal) => {
          const response = await fetch(`${url}${path}`, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(probeTimeoutMs)]),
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
      duration: timeoutMs,
      orElse: () => Effect.fail(new DOMException('Workspace readiness timed out', 'TimeoutError')),
    }),
  );
}

/** Resolves with the workspace origin, or rejects with the failure or the abort reason. */
export async function waitForOrigin(
  instance: WorkspaceInstance,
  path: string,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<string> {
  const outcome = await Effect.runPromise(Effect.result(answered(instance, path, timeoutMs)), {
    signal,
  }).catch((error: unknown) => {
    if (signal.aborted) throw signal.reason;
    throw error;
  });
  if (Result.isFailure(outcome)) throw outcome.failure;
  return outcome.success;
}
