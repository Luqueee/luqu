import { LuquError, select, withSession } from '@luqu/runtime';
import type { Capabilities, Environment, Session } from '@luqu/runtime';
import { Data, Effect, Exit, Result, Scope } from 'effect';
import type { SessionOutputs } from './bindings';
import type { Bindings, CloseOptions, Names, SessionScope } from './bindings';

export interface Acquired {
  readonly outputs: SessionOutputs;
  readonly kept: () => Promise<readonly string[]>;
  release(): Promise<void>;
}

export class SessionError extends Data.TaggedError('SessionError')<{ readonly cause: unknown }> {}

export const attempt = <A>(operation: () => Promise<A>) =>
  Effect.tryPromise({ try: operation, catch: (cause) => new SessionError({ cause }) });

export async function run<A>(
  program: Effect.Effect<A, SessionError>,
  signal?: AbortSignal,
): Promise<A> {
  const result = await Effect.runPromise(Effect.result(program), signal ? { signal } : undefined);
  if (Result.isFailure(result)) throw result.failure.cause;
  return result.success;
}

async function runUnknown<A>(program: Effect.Effect<A, unknown>, signal?: AbortSignal): Promise<A> {
  const result = await Effect.runPromise(Effect.result(program), signal ? { signal } : undefined);
  if (Result.isFailure(result)) throw result.failure;
  return result.success;
}

function deferred<T>() {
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

/** Uses the outputs of resources that a host process acquired; nothing is started or released. */
export function attach(
  environment: Environment,
  roots: readonly string[],
  outputs: SessionOutputs,
): Acquired {
  const needed = Object.keys(select(environment, roots));
  const missing = needed.filter((name) => !Object.hasOwn(outputs, name));
  if (missing.length > 0)
    throw new LuquError(
      'missing_resource',
      `The host did not acquire: ${missing.join(', ')}; add them to its names`,
    );
  return {
    outputs: Object.fromEntries(Object.entries(outputs).filter(([name]) => needed.includes(name))),
    kept: async () => [],
    release: async () => {},
  };
}

/** Holds a session open until `release`, so a scope can outlive a callback. */
export async function acquire(
  environment: Environment,
  roots: readonly string[],
  options: { readonly capabilities: Capabilities; readonly signal?: AbortSignal },
): Promise<Acquired> {
  const wanted = select(environment, roots);
  if (Object.keys(wanted).length === 0)
    return { outputs: {}, kept: async () => [], release: async () => {} };
  return runAcquire(wanted, options);
}

async function runAcquire(
  wanted: Environment,
  options: { readonly capabilities: Capabilities; readonly signal?: AbortSignal },
): Promise<Acquired> {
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
      { capabilities: options.capabilities, ...(options.signal ? { signal: options.signal } : {}) },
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
      release: () =>
        (closed ??= (async () => {
          await Effect.runPromise(Scope.close(scope, Exit.void));
          if (releaseFailed) throw releaseError;
        })()),
    };
  });
  return run(program, options.signal);
}

interface Attachable<B extends Bindings> {
  session(
    names: readonly Names<B>[],
    options: { readonly outputs: SessionOutputs },
  ): Promise<SessionScope<B, Names<B>>>;
}

export async function openScopes<B extends Bindings>(
  lq: Attachable<B>,
  outputs: () => SessionOutputs | undefined,
  names: readonly Names<B>[],
) {
  const sessionResult = await Effect.runPromise(
    Effect.result(
      Effect.tryPromise({
        try: () => {
          const current = outputs();
          if (!current)
            throw new LuquError(
              'missing_resource',
              'Run these tests with `luqu test`: it acquires the project resources',
            );
          return lq.session(names, { outputs: current });
        },
        catch: (error) => error,
      }),
    ),
  );
  if (Result.isFailure(sessionResult)) throw sessionResult.failure;
  const session = sessionResult.success;
  const result = await Effect.runPromise(
    Effect.result(
      Effect.tryPromise({
        try: () => session.suite(names),
        catch: (error) => error,
      }).pipe(
        Effect.onError(() =>
          Effect.asVoid(
            Effect.result(
              Effect.tryPromise({ try: () => session.close(), catch: (error) => error }),
            ),
          ),
        ),
      ),
    ),
  );
  if (Result.isFailure(result)) throw result.failure;
  return { session, suite: result.success };
}

export async function startScopes<
  T extends { readonly all: Map<string, unknown>; close(): Promise<void> },
>(
  names: readonly string[],
  open: () => Promise<T>,
  nested: (session: T, names: readonly string[]) => Effect.Effect<T, unknown>,
  signal?: AbortSignal,
): Promise<AsyncDisposable> {
  let releaseError: unknown;
  let releaseFailed = false;
  const program = Effect.gen(function* () {
    const lifetime = yield* Scope.make();
    return yield* Effect.gen(function* () {
      const session = yield* Scope.provide(
        Effect.acquireRelease(Effect.tryPromise({ try: open, catch: (error) => error }), (owned) =>
          Effect.tryPromise({ try: () => owned.close(), catch: (error) => error }).pipe(
            Effect.catch((error) =>
              Effect.sync(() => {
                releaseFailed = true;
                releaseError = error;
              }),
            ),
          ),
        ),
        lifetime,
      );
      const test = yield* nested(session, names);
      const values = names
        .filter((name) => test.all.has(name))
        .map((name): [string, unknown] => [name, test.all.get(name)]);
      let closed: Promise<void> | undefined;
      return Object.assign(Object.fromEntries(values), {
        [Symbol.asyncDispose]: () =>
          (closed ??= (async () => {
            await Effect.runPromise(Scope.close(lifetime, Exit.void));
            if (releaseFailed) throw releaseError;
          })()),
      });
    }).pipe(
      Effect.onExit((exit) =>
        Exit.isFailure(exit) ? Scope.close(lifetime, Exit.void) : Effect.void,
      ),
    );
  });
  return runUnknown(program, signal);
}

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
) {
  return Scope.provide(
    Effect.acquireRelease(acquireValue, (value) =>
      attempt(async () => release(value)).pipe(
        Effect.catch((error) =>
          Effect.sync(() => {
            lifetime.errors.push(error.cause);
          }),
        ),
      ),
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
