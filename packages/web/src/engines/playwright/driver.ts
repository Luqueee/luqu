import { Effect, Result } from 'effect';
import type { Browser, BrowserContext, BrowserType, Page } from 'playwright-core';
import { attempt } from '../../driver';
import type { WebBrowser, WebContext, WebDriver } from '../../driver';
import { observeContext } from './event';
import { closing, execute, own } from '../lifecycle';
import { wrapPage } from './page';

const bodyCapabilities = { request: false, response: false } as const;

function wrapContext(
  native: BrowserContext,
  release: () => Promise<void>,
  onClose: () => void,
): WebContext<Page> {
  const observation = observeContext(native);
  let closingContext: Promise<void> | undefined;
  const close = () =>
    (closingContext ??= execute(
      closing(async () => {
        const pending = observation.stop();
        await release();
        await pending;
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            observation.end();
            onClose();
          }),
        ),
      ),
    ));
  return {
    events: observation.events,
    newPage: () => execute(attempt(async () => wrapPage(await native.newPage()))),
    close,
    [Symbol.asyncDispose]: close,
  };
}

function wrapBrowser(native: Browser, release: () => Promise<void>): WebBrowser<Page> {
  const contexts = new Set<WebContext<Page>>();
  let closingBrowser: Promise<void> | undefined;
  const close = () =>
    (closingBrowser ??= execute(
      Effect.gen(function* () {
        const outcomes = yield* Effect.forEach(contexts, (context) =>
          Effect.result(closing(() => context.close())),
        );
        for (const outcome of outcomes) {
          if (Result.isFailure(outcome)) yield* Effect.fail(outcome.failure);
        }
      }).pipe(Effect.ensuring(Effect.orDie(closing(release)))),
    ));
  const newContext = (options?: Parameters<WebBrowser['newContext']>[0]) =>
    execute(
      Effect.gen(function* () {
        if (options?.bodies)
          return yield* Effect.fail(new Error('Body capture unavailable: request, response'));
        if (closingBrowser) return yield* Effect.fail(new Error('Browser is closed'));
        const resource = yield* own(
          attempt(() => native.newContext()),
          (context: BrowserContext) => closing(() => context.close()),
        );
        if (closingBrowser) {
          yield* closing(resource.close);
          return yield* Effect.fail(new Error('Browser is closed'));
        }
        const context = wrapContext(resource.value, resource.close, () => contexts.delete(context));
        contexts.add(context);
        return context;
      }),
    );
  return { bodyCapabilities, newContext, close, [Symbol.asyncDispose]: close };
}

function loadPeer() {
  // The optional peer must not load during a cold import.
  return attempt(() => import('playwright-core')).pipe(
    Effect.mapError((error) => {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'ERR_MODULE_NOT_FOUND' &&
        error.message.includes('playwright-core')
      ) {
        return new Error('Install the optional peer: npm install playwright-core@1.58.2', {
          cause: error,
        });
      }
      return error;
    }),
  );
}

function launchNative(
  peer: Record<'chromium' | 'firefox' | 'webkit', BrowserType>,
  name: 'chromium' | 'firefox' | 'webkit',
  headless?: boolean,
) {
  return attempt(() =>
    peer[name].launch({
      ...(headless === undefined ? {} : { headless }),
      ...(name === 'chromium' ? { chromiumSandbox: true } : {}),
    }),
  ).pipe(
    Effect.mapError((error) =>
      error instanceof Error && /executable doesn't exist/i.test(error.message)
        ? new Error(`Install the ${name} browser: npx playwright-core install ${name}`, {
            cause: error,
          })
        : error,
    ),
  );
}

/**
 * A Playwright driver; the optional peer and browser are loaded only at launch.
 * Aborting navigation closes the native page to stop it.
 */
export function playwright(): WebDriver {
  return {
    name: 'playwright',
    bodyCapabilities,
    launch: (options, { signal }) =>
      execute(
        Effect.gen(function* () {
          const peer = yield* loadPeer();
          const resource = yield* own(
            launchNative(peer, options.browser ?? 'chromium', options.headless),
            (browser: Browser) => closing(() => browser.close()),
          );
          return wrapBrowser(resource.value, resource.close);
        }),
        signal,
      ),
  };
}
