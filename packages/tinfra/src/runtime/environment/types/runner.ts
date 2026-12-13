import type {
  Bindings,
  Host,
  Names,
  Selected,
  SessionScope,
  SessionOutputs,
  StartOptions,
} from './bindings';
import type { IntrospectOptions, IntrospectResult } from '../introspect';

/** Declares one test in a runner: its name, the runner's own options and its body. */
export type RunnerTest<O extends object> = (name: string, options: O, fn: () => unknown) => unknown;

/**
 * What Tinfra needs from a test runner. Vitest, `node:test` and others implement it with a few lines;
 * Tinfra never imports any of them.
 *
 * @typeParam O - The runner's own per-test options (timeouts, retries...), passed through untouched.
 * @remarks `afterAll` must be per test file. Scopes are opened by the first test that runs, never in
 * a hook, because a runner may run hooks before the file has declared its tests (`node:test` does).
 * `outputs` returns what `tinfra test` handed to this process.
 */
export interface Runner<O extends object = object> {
  /** Declares a test; `skip` and `only` declare a skipped or focused one. */
  readonly test: RunnerTest<O> & { readonly skip: RunnerTest<O>; readonly only: RunnerTest<O> };
  /** Runs `fn` once after the last test of the file. */
  afterAll(fn: () => unknown): unknown;
  /** The outputs of the resources `tinfra test` acquired; `undefined` outside `tinfra test`. */
  outputs(): SessionOutputs | undefined;
}

export interface TinfraTesting<Description> {
  /** Reads the configuration of this project's managed test runner. */
  testing(): { readonly inferNeeds: boolean };
  /** Configures static inference of test dependencies in the managed runner. */
  testing(options: { readonly inferNeeds: boolean }): Description;
}

/** Options of a test declared through {@link TinfraTest}: the runner's own, plus the bindings it uses. */
export type TinfraTestOptions<N extends readonly string[], O extends object> = O & {
  /** The bindings the test receives, and what they need. Only these are opened. */
  readonly needs: N;
};

interface UseBindings<B extends Bindings> {
  <N extends Names<B>>(name: N): Promise<Selected<B, N>[N]>;
  <const N extends readonly Names<B>[]>(
    names: N,
  ): Promise<{ [I in keyof N]: Selected<B, N[I]>[N[I]] }>;
}

type TestBindings<B extends Bindings> = Omit<Selected<B, Names<B>>, 'use'> & {
  readonly use: UseBindings<B>;
};

/** Declares one test; the callback receives the bindings listed in `needs`, typed. */
export interface TinfraRegister<B extends Bindings, O extends object> {
  <const N extends readonly Names<B>[]>(
    name: string,
    options: TinfraTestOptions<N, O>,
    fn: (values: Selected<B, N[number]>) => unknown,
  ): void;
  /** Infer the callback bindings with `tinfra test`, or use the standalone `use` helper. */
  (name: string, fn: (values: TestBindings<B>) => unknown): void;
}

/** `test` of a project: declare tests that use its bindings. `skip` and `only` work as in the runner. */
export interface TinfraTest<B extends Bindings, O extends object> extends TinfraRegister<B, O> {
  readonly skip: TinfraRegister<B, O>;
  readonly only: TinfraRegister<B, O>;
}

/**
 * What a `Tinfra` offers once it is described: start it, acquire its resources for other processes,
 * open scopes, connect it to a test runner or read the schema of a database.
 *
 * @typeParam B - The bindings declared so far; see `Tinfra`.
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
   * Acquires shared resources for a process that runs tests elsewhere.
   *
   * Pass the `outputs` to the workers, which attach with `session(names, { outputs })`. Each worker
   * starts its own dependents of isolated bindings in the corresponding suite or test scope.
   *
   * @param names - Bindings to acquire, with what they need; every resource when omitted.
   * @param options - Cancellation.
   * @returns The outputs to hand over, and `close()` (or `await using`) to release.
   * @throws Like `Tinfra.start`.
   * @example
   * ```ts
   * await using host = await lq.host();
   * await runTests({ provide: { outputs: host.outputs } });
   * ```
   */
  host(
    names?: readonly Names<B>[],
    options?: Pick<StartOptions, 'signal' | 'onProgress'>,
  ): Promise<Host>;
  /**
   * Opens the longest-lived scope: acquires the resources `names` need and builds their session
   * values. Open shorter-lived scopes inside it with `SessionScope.suite` and `.test`.
   *
   * It is what a test-runner integration uses: one session per run, a suite scope per file, a test
   * scope per test.
   *
   * @param names - The bindings to open. Include everything any test inside will ask for.
   * @param options - Cancellation, and `outputs` to attach to resources a `Tinfra.host` already
   * acquired instead of acquiring them.
   * @returns The session scope. Close it (or `await using`) to release everything.
   * @throws Like `Tinfra.start`.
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
   * @param runner - The runner: `vitest` from `tinfra/vitest`, or your own {@link Runner}.
   * @returns A `test` function; each test receives the bindings listed in its `needs`, typed.
   * @throws When a test runs outside `tinfra test`: the resources would not exist.
   * @remarks `tinfra test` acquires the resources once; each file opens its own suite scope and each
   * test its own test scope, closed when it ends. The callback receives the bindings, not the
   * runner's context. Concurrent tests are not offered.
   * @example
   * ```ts
   * export const test = lq.test(vitest);
   * test('creates a user', { needs: ['api', 'db'] }, async ({ api }) => {});
   * ```
   */
  test<O extends object>(runner: Runner<O>): TinfraTest<B, O>;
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
   * const { stale } = await lq.introspect('db', { dir: '.tinfra', check: true });
   * ```
   */
  introspect(name: Names<B>, options: IntrospectOptions): Promise<IntrospectResult>;
  /**
   * Removes the containers that earlier runs left behind and whose process no longer exists; the
   * same sweep a session does when it starts (`tinfra clean`).
   *
   * @param options - `signal`: cancels the sweep; by default it gives up after 30 s.
   * @returns The ids of the containers it removed.
   * @throws If no container platform is registered with `use`.
   */
  clean(options?: Pick<StartOptions, 'signal'>): Promise<readonly string[]>;
}
