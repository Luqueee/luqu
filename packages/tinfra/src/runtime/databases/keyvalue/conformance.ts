import { deepStrictEqual, ok, rejects } from 'node:assert/strict';
import type { KeyValueConnection, KeyValueDriver } from './driver';

/** What the store under test needs. */
export interface KeyValueConformanceOptions {
  /** The outputs of the running store, such as `url`. */
  readonly outputs: Readonly<Record<string, string>>;
  /** Every key the suite touches starts with it, and the suite removes them; use one nobody else uses. */
  readonly prefix: string;
}

/** One check of the conformance suite. */
export interface KeyValueConformanceCheck {
  readonly name: string;
  /** Rejects when the driver breaks the contract. */
  run(): Promise<void>;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function connected(
  driver: KeyValueDriver,
  options: KeyValueConformanceOptions,
  use: (connection: KeyValueConnection, key: (name: string) => string) => Promise<void>,
) {
  await using connection = await driver.connect(options.outputs, {
    signal: new AbortController().signal,
  });
  const key = (name: string) => `${options.prefix}${name}`;
  try {
    await use(connection, key);
  } finally {
    for (const name of await connection.scan(`${options.prefix}*`)) await connection.delete(name);
  }
}

const check = (name: string, run: KeyValueConformanceCheck['run']) => ({ name, run });

function values(driver: KeyValueDriver, options: KeyValueConformanceOptions) {
  return [
    check('stores and reads values of any shape', () =>
      connected(driver, options, async (connection, key) => {
        for (const [index, value] of ['', 'ñ ✓ 日本', 'a\nb\r\n', 'x'.repeat(10_000)].entries()) {
          await connection.set(key(`v${index}`), value, {});
          deepStrictEqual(await connection.get(key(`v${index}`)), value);
        }
      }),
    ),
    check('reports a missing key as undefined and overwrites an existing one', () =>
      connected(driver, options, async (connection, key) => {
        deepStrictEqual(await connection.get(key('missing')), undefined);
        deepStrictEqual(await connection.exists(key('missing')), false);
        await connection.set(key('a'), '1', {});
        await connection.set(key('a'), '2', {});
        deepStrictEqual(await connection.get(key('a')), '2');
        deepStrictEqual(await connection.exists(key('a')), true);
      }),
    ),
    check('deletes a key and says whether it existed', () =>
      connected(driver, options, async (connection, key) => {
        await connection.set(key('a'), '1', {});
        deepStrictEqual(await connection.delete(key('a')), true);
        deepStrictEqual(await connection.delete(key('a')), false);
        deepStrictEqual(await connection.get(key('a')), undefined);
      }),
    ),
    check('scans the keys that match a pattern', () =>
      connected(driver, options, async (connection, key) => {
        for (const name of ['a:1', 'a:2', 'b:1']) await connection.set(key(name), 'x', {});
        deepStrictEqual((await connection.scan(key('a:*'))).toSorted(), [key('a:1'), key('a:2')]);
        deepStrictEqual(await connection.scan(key('none:*')), []);
      }),
    ),
  ];
}

function lifetimes(driver: KeyValueDriver, options: KeyValueConformanceOptions) {
  return [
    check('reports the lifetime of a key, and none for a key without one', () =>
      connected(driver, options, async (connection, key) => {
        await connection.set(key('a'), '1', { ttlSeconds: 100 });
        const left = await connection.ttl(key('a'));
        ok(left !== undefined && left >= 1 && left <= 100, `Unexpected ttl ${String(left)}`);
        await connection.set(key('a'), '1', {});
        deepStrictEqual(await connection.ttl(key('a')), undefined);
        deepStrictEqual(await connection.ttl(key('missing')), undefined);
      }),
    ),
    check('expires a key after its lifetime', () =>
      connected(driver, options, async (connection, key) => {
        await connection.set(key('a'), '1', { ttlSeconds: 1 });
        await wait(1500);
        deepStrictEqual(await connection.get(key('a')), undefined);
      }),
    ),
  ];
}

/**
 * The checks every {@link KeyValueDriver} must pass: values of any shape, missing keys, overwrite,
 * delete, pattern scans, lifetimes, a connection attempt that is already cancelled, and a
 * connection that closes twice.
 *
 * @param driver - The driver under test.
 * @param options - A running store and a key prefix the suite may use and clean.
 * @returns Checks to run one by one from your test runner; they need the store in `options`.
 * @example
 * ```ts
 * for (const check of runKeyValueDriverConformance(driver, { outputs, prefix: 'tinfra:conf:' }))
 *   it(check.name, () => check.run());
 * ```
 */
export function runKeyValueDriverConformance(
  driver: KeyValueDriver,
  options: KeyValueConformanceOptions,
): readonly KeyValueConformanceCheck[] {
  return [
    ...values(driver, options),
    ...lifetimes(driver, options),
    {
      name: 'refuses to connect once cancelled',
      run: () => rejects(driver.connect(options.outputs, { signal: AbortSignal.abort() })),
    },
    {
      name: 'closes a connection twice without failing',
      async run() {
        const connection = await driver.connect(options.outputs, {
          signal: new AbortController().signal,
        });
        await connection[Symbol.asyncDispose]();
        await connection[Symbol.asyncDispose]();
      },
    },
  ];
}
