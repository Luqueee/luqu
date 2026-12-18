import { select } from '../../../execution/graph';
import { withSession } from '../../../execution';
import { missingBinaries, requireBinaries } from '../../../resources';
import type { Capabilities, Environment } from '../../../resources';
import type { Session, SessionOptions } from '../../../execution';
import { Effect, Exit, Scope } from 'effect';
import { attempt, run } from '../lifetime';
import type { CloseOptions, SessionOutputs } from '../../types';
import { closeChecked } from './expect';

export interface Acquired {
  readonly outputs: SessionOutputs;
  readonly kept: () => Promise<readonly string[]>;
  /** Checks `expect` (unless `failed`), releases everything, then throws what failed. */
  release(options?: CloseOptions): Promise<void>;
}

export function deferred<T>() {
  const settle = { resolve: (_value: T) => {}, reject: (_error: unknown) => {} };
  const promise = new Promise<T>((resolve, reject) => {
    settle.resolve = resolve;
    settle.reject = reject;
  });
  return {
    promise,
    resolve: (value: T) => settle.resolve(value),
    reject: (error: unknown) => settle.reject(error),
  };
}

/** What acquiring needs besides the resources. */
export interface AcquireOptions {
  readonly capabilities: Capabilities;
  readonly signal?: AbortSignal;
  readonly onProgress?: SessionOptions['onProgress'];
}

/** Holds a session open until `release`, so a scope can outlive a callback. */
export async function acquire(
  environment: Environment,
  roots: readonly string[],
  options: AcquireOptions,
): Promise<Acquired> {
  const wanted = select(environment, roots);
  if (Object.keys(wanted).length === 0)
    return { outputs: {}, kept: async () => [], release: async () => {} };
  requireBinaries(missingBinaries(wanted));
  return runAcquire(wanted, options);
}

/** The declared executables missing for what starting `roots` of `environment` would start. */
export function missingIn(environment: Environment, roots: readonly string[]) {
  return missingBinaries(select(environment, roots));
}

export async function runAcquire(wanted: Environment, options: AcquireOptions): Promise<Acquired> {
  const ready = deferred<Session>();
  const held = deferred<void>();
  let releaseError: unknown;
  let releaseFailed = false;
  const program = Effect.gen(function* () {
    const scope = yield* Scope.make();
    const finished = withSession(
      wanted,
      async (session) => {
        ready.resolve(session);
        await held.promise;
      },
      {
        capabilities: options.capabilities,
        ...(options.signal ? { signal: options.signal } : {}),
        ...(options.onProgress ? { onProgress: options.onProgress } : {}),
      },
    );
    finished.catch(ready.reject);
    yield* Scope.addFinalizer(
      scope,
      attempt(async () => {
        held.resolve(undefined);
        await finished;
      }).pipe(
        Effect.catch((error) =>
          Effect.sync(() => {
            releaseFailed = true;
            releaseError = error.cause;
          }),
        ),
      ),
    );
    const session = yield* attempt(() => ready.promise).pipe(
      Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(scope, Exit.void) : Effect.void)),
    );
    let closed: Promise<void> | undefined;
    return {
      outputs: session.outputs,
      kept: () => session.kept(),
      release: (closing?: CloseOptions) =>
        (closed ??= closeChecked(wanted, session.outputs, closing?.failed === true, async () => {
          await Effect.runPromise(Scope.close(scope, Exit.void));
          if (releaseFailed) throw releaseError;
        })),
    };
  });
  return run(program, options.signal);
}
