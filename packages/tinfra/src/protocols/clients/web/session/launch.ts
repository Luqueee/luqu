import { Effect } from 'effect';
import { attempt, run } from '../driver';
import type { LaunchOptions, WebDriver } from '../driver';
import { openPage } from './page';
import type { ObservedPage, PageOptions } from './page';

/** What `launch` accepts: the driver's options and a signal that cancels the launch. */
export interface LaunchSettings extends LaunchOptions {
  readonly signal?: AbortSignal;
}

/** A browser started by `launch`. */
export interface LaunchedBrowser<Native = unknown> extends AsyncDisposable {
  readonly bodyCapabilities: WebDriver['bodyCapabilities'];
  /** A page in a context of its own; close it, or dispose it, when the test ends. */
  page(options: PageOptions): Promise<ObservedPage<Native>>;
  /** Idempotent; closes the contexts left open. */
  close(): Promise<void>;
}

/**
 * Starts a browser with a driver.
 *
 * @param driver - The browser technology, for example the result of an engine factory.
 * @param settings - Driver options and an abort signal.
 * @returns The browser; dispose it with `await using` or close it.
 * @throws The reason of `settings.signal` if it aborts before the browser is ready, with the
 * browser closed.
 * @example
 * ```ts
 * tinfra.value('browser', () => launch(driver), { scope: 'session' });
 * ```
 */
export function launch<Native>(
  driver: WebDriver<Native>,
  settings: LaunchSettings = {},
): Promise<LaunchedBrowser<Native>> {
  const { signal = new AbortController().signal, ...options } = settings;
  return run(
    Effect.gen(function* () {
      yield* Effect.try({ try: () => signal.throwIfAborted(), catch: (error) => error });
      const browser = yield* attempt(() => driver.launch(options, { signal }));
      // A driver that finished before it noticed the abort must not leave its browser behind.
      if (signal.aborted) {
        yield* Effect.ignore(attempt(() => browser.close()));
        return yield* Effect.fail(signal.reason);
      }
      return {
        bodyCapabilities: driver.bodyCapabilities,
        page: (pageOptions: PageOptions) => openPage(browser, pageOptions),
        close: () => browser.close(),
        [Symbol.asyncDispose]: () => browser.close(),
      };
    }),
  );
}
