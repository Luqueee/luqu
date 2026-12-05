import { Effect, Exit, Result } from 'effect';
import { openScopes } from './session';
import type {
  Bindings,
  Host,
  Names,
  Scope,
  Selected,
  SessionScope,
  SuiteScope,
  SessionOutputs,
  StartOptions,
} from './bindings';
import type { IntrospectOptions, IntrospectResult } from './introspect';

/** Declares one test in a runner: its name, the runner's own options and its body. */
export type RunnerTest<O extends object> = (name: string, options: O, fn: () => unknown) => unknown;

/**
 * What Luqu needs from a test runner. Vitest, `node:test` and others implement it with a few lines;
 * Luqu never imports any of them.
 *
 * @typeParam O - The runner's own per-test options (timeouts, retries...), passed through untouched.
 * @remarks `afterAll` must be per test file. Scopes are opened by the first test that runs, never in
 * a hook, because a runner may run hooks before the file has declared its tests (`node:test` does).
 * `outputs` returns what `luqu test` handed to this process.
 */
export interface Runner<O extends object = object> {
  /** Declares a test; `skip` and `only` declare a skipped or focused one. */
  readonly test: RunnerTest<O> & { readonly skip: RunnerTest<O>; readonly only: RunnerTest<O> };
  /** Runs `fn` once after the last test of the file. */
  afterAll(fn: () => unknown): unknown;
  /** The outputs of the resources `luqu test` acquired; `undefined` outside `luqu test`. */
  outputs(): SessionOutputs | undefined;
}

/** Options of a test declared through {@link LuquTest}: the runner's own, plus the bindings it uses. */
export type LuquTestOptions<N extends readonly string[], O extends object> = O & {
  /** The bindings the test receives, and what they need. Only these are opened. */
  readonly needs: N;
};

/** Declares one test; the callback receives the bindings listed in `needs`, typed. */
export interface LuquRegister<B extends Bindings, O extends object> {
  <const N extends readonly Names<B>[]>(
    name: string,
    options: LuquTestOptions<N, O>,
    fn: (values: Selected<B, N[number]>) => unknown,
  ): void;
}

/** `test` of a project: declare tests that use its bindings. `skip` and `only` work as in the runner. */
export interface LuquTest<B extends Bindings, O extends object> extends LuquRegister<B, O> {
  readonly skip: LuquRegister<B, O>;
  readonly only: LuquRegister<B, O>;
}

/** The part of a `Luqu` that connects it to a runner: opening the session scope. */
interface Attachable<B extends Bindings> {
  session(
    names: readonly Names<B>[],
    options: { readonly outputs: SessionOutputs },
  ): Promise<SessionScope<B, Names<B>>>;
}

async function runScoped<B extends Bindings, N extends Names<B>>(
  open: () => Promise<Scope<B, N>>,
  fn: (values: Scope<B, N>['values']) => unknown,
  name: string,
) {
  let cleanupError: unknown;
  let cleanupFailed = false;
  const program = Effect.scoped(
    Effect.gen(function* () {
      const scope = yield* Effect.acquireRelease(
        Effect.tryPromise({ try: open, catch: (error) => error }),
        (owned, exit) =>
          Effect.tryPromise({
            try: () => owned.close({ failed: Exit.isFailure(exit), name }),
            catch: (error) => error,
          }).pipe(
            Effect.catch((error) =>
              Effect.sync(() => {
                cleanupFailed = true;
                cleanupError = error;
              }),
            ),
          ),
      );
      yield* Effect.tryPromise({ try: async () => fn(scope.values), catch: (error) => error });
    }),
  );
  const result = await Effect.runPromise(Effect.result(program));
  if (cleanupFailed) throw cleanupError;
  if (Result.isFailure(result)) throw result.failure;
}

/** Connects a project to a runner; see `Luqu.test`. */
export function createTest<B extends Bindings, O extends object>(
  lq: Attachable<B>,
  runner: Runner<O>,
): LuquTest<B, O> {
  const wanted = new Set<Names<B>>();
  let opened:
    | Promise<{ session: SessionScope<B, Names<B>>; suite: SuiteScope<B, Names<B>> }>
    | undefined;
  // Opened by the first test that runs: by then the file has declared every test, so `wanted` is complete.
  const open = () => (opened ??= openScopes(lq, () => runner.outputs(), [...wanted]));
  runner.afterAll(async () => {
    const pending = opened;
    if (!pending) return;
    const program = Effect.gen(function* () {
      const result = yield* Effect.result(
        Effect.tryPromise({ try: () => pending, catch: (error) => error }),
      );
      if (Result.isSuccess(result))
        yield* Effect.tryPromise({
          try: () => result.success.session.close(),
          catch: (error) => error,
        });
    });
    const result = await Effect.runPromise(Effect.result(program));
    if (Result.isFailure(result)) throw result.failure;
  });
  const register =
    (run: RunnerTest<O>): LuquRegister<B, O> =>
    (name, options, fn) => {
      for (const binding of options.needs) wanted.add(binding);
      run(name, options, () =>
        runScoped(async () => (await open()).suite.test(options.needs), fn, name),
      );
    };
  return Object.assign(register(runner.test), {
    skip: register(runner.test.skip),
    only: register(runner.test.only),
  });
}

/**
 * What a `Luqu` offers once it is described: start it, acquire its resources for other processes,
 * open scopes, connect it to a test runner or read the schema of a database.
 *
 * @typeParam B - The bindings declared so far; see `Luqu`.
 */
export interface Running<B extends Bindings> {
  /**
   * Acquires the named bindings and everything they need, opens the session, suite and test scopes
   * at once, and returns the values.
   *
   * It is the shortest way to use a project from any runner. Release happens when the result is
   * disposed (`await using`), in reverse order of acquisition, even if the test failed.
   *
   * @param names - What to start. Only these, and what they need, are acquired.
   * @param options - Cancellation.
   * @returns The requested values by name, plus `[Symbol.asyncDispose]`.
   * @throws If a name is not bound, or a resource fails to start (a `ResourceError` whose `id` and
   * `phase` say which and when; what had started is released first). A failure of a service after
   * `start` returned is reported when the result is disposed.
   * @example
   * ```ts
   * test('creates a user', async () => {
   *   await using env = await lq.start(['api', 'db']);
   *   await fetch(`${env.api.url}/users`, { method: 'POST' });
   * });
   * ```
   */
  start<const N extends readonly Names<B>[]>(
    names: N,
    options?: StartOptions,
  ): Promise<Selected<B, N[number]> & AsyncDisposable>;
  /**
   * Acquires resources and nothing else, for a process that runs tests elsewhere.
   *
   * A test runner with workers acquires the infrastructure once in its main process, hands
   * the `outputs` of the {@link Host} to the workers, and each worker attaches with `session(names, { outputs })`. Values are never acquired here: they are built where the tests run.
   *
   * @param names - Bindings to acquire, with what they need; every resource when omitted.
   * @param options - Cancellation.
   * @returns The outputs to hand over, and `close()` (or `await using`) to release.
   * @throws Like `Luqu.start`.
   * @example
   * ```ts
   * await using host = await lq.host();
   * await runTests({ provide: { outputs: host.outputs } });
   * ```
   */
  host(names?: readonly Names<B>[], options?: Pick<StartOptions, 'signal'>): Promise<Host>;
  /**
   * Opens the longest-lived scope: acquires the resources `names` need and builds their session
   * values. Open shorter-lived scopes inside it with `SessionScope.suite` and `.test`.
   *
   * It is what a test-runner integration uses: one session per run, a suite scope per file, a test
   * scope per test.
   *
   * @param names - The bindings to open. Include everything any test inside will ask for.
   * @param options - Cancellation, and `outputs` to attach to resources a `Luqu.host` already
   * acquired instead of acquiring them.
   * @returns The session scope. Close it (or `await using`) to release everything.
   * @throws Like `Luqu.start`.
   * @example
   * ```ts
   * await using session = await lq.session(['db', 'users']);
   * const suite = await session.suite(['db', 'users']);
   * const test = await suite.test(['users']);
   * await test.close();
   * ```
   */
  session<const N extends readonly Names<B>[]>(
    names: N,
    options?: StartOptions,
  ): Promise<SessionScope<B, N[number]>>;
  /**
   * Connects the project to a test runner and returns its `test` function.
   *
   * @typeParam O - The runner's own per-test options, which `test` accepts next to `needs`.
   * @param runner - The runner: `vitest` from `luqu/vitest`, or your own {@link Runner}.
   * @returns A `test` function; each test receives the bindings listed in its `needs`, typed.
   * @throws When a test runs outside `luqu test`: the resources would not exist.
   * @remarks `luqu test` acquires the resources once; each file opens its own suite scope and each
   * test its own test scope, closed when it ends. The callback receives the bindings, not the
   * runner's context. Concurrent tests are not offered.
   * @example
   * ```ts
   * export const test = lq.test(vitest);
   * test('creates a user', { needs: ['api', 'db'] }, async ({ api }) => {});
   * ```
   */
  test<O extends object>(runner: Runner<O>): LuquTest<B, O>;
  /**
   * Reads the schema of a database resource and writes it as `<dir>/<name>/schema.ts`.
   *
   * Starts the resource, runs its migration, reads its catalog and releases it; compilation never does.
   *
   * @param name - A bound resource that offers a schema, such as `postgres({ migrate })`.
   * @param options - Where to write, `check` to only compare, and cancellation.
   * @returns The file, the schema, and `stale` when `check` found the file missing or different.
   * @throws If the binding offers no schema, the migration fails, or the resource fails to start.
   * @example
   * ```ts
   * const { stale } = await lq.introspect('db', { dir: '.luqu', check: true });
   * ```
   */
  introspect(name: Names<B>, options: IntrospectOptions): Promise<IntrospectResult>;
}
