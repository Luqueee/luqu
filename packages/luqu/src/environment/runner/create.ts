import { Effect, Exit, Result } from 'effect';
import { openScopes } from '../core';
import type { Bindings, Names, Scope, SessionOutputs, SessionScope, SuiteScope } from '../types';
import type { LuquRegister, LuquTest, Runner, RunnerTest } from '../types';

/** The part of a `Luqu` that connects it to a runner: opening the session scope. */
export interface Attachable<B extends Bindings> {
  session(
    names: readonly Names<B>[],
    options: { readonly outputs: SessionOutputs },
  ): Promise<SessionScope<B, Names<B>>>;
}

export async function runScoped<B extends Bindings, N extends Names<B>>(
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
