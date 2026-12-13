# Public API: tinfra/vitest

<!-- Changes require maintainer review. -->

## Exports

````text
/**
 * Vitest as a Tinfra {@link Runner}: pass it to `Tinfra.test`.
 *
 * `tinfra test` acquires the resources once, in its main process, and provides their outputs to the
 * workers; each test file then attaches to them. Vitest's own test options (`timeout`, `retry`...)
 * go in the options of each test next to `needs`.
 *
 * @remarks Needs `isolate` (Vitest's default): each file evaluates the module that calls
 * `lq.test(vitest)` on its own, which gives it its own scopes. The first test of a file opens them,
 * so it also pays for building the `session` and `suite` values; give it a longer `timeout` if those are slow.
 * @example
 * ```ts
 * // test.ts
 * import { vitest } from 'tinfra/vitest';
 * import lq from '../../vitest/tinfra.config';
 * export const test = lq.test(vitest);
 *
 * // users.test.ts
 * import { test } from '../../vitest/test';
 * test('creates a user', { needs: ['api'], timeout: 10_000 }, async ({ api }) => {
 *   await fetch(`${api.url}/users`, { method: 'POST' });
 * });
 * ```
 */
export declare const vitest: Runner<TestOptions>;
````

## Referenced, not exported

```text
/** The outputs of acquired resources by binding name; plain strings, so they can cross a process boundary. */
export type SessionOutputs = Readonly<Record<string, Readonly<Record<string, string>>>>;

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
    readonly test: RunnerTest<O> & {
        readonly skip: RunnerTest<O>;
        readonly only: RunnerTest<O>;
    };
    /** Runs `fn` once after the last test of the file. */
    afterAll(fn: () => unknown): unknown;
    /** The outputs of the resources `tinfra test` acquired; `undefined` outside `tinfra test`. */
    outputs(): SessionOutputs | undefined;
}
```
