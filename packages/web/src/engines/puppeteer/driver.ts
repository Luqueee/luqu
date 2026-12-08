import { Effect, Result } from 'effect';
import type { Browser, BrowserContext } from 'puppeteer-core';
import type * as Puppeteer from 'puppeteer-core';
import { attempt } from '../../driver';
import type { WebBrowser, WebContext, WebDriver } from '../../driver';
import { observeContext } from './events';
import { closing, execute, own } from '../lifecycle';
import { wrapPage } from './page';

const bodyCapabilities = { request: false, response: false } as const;

function wrapContext(
  native: BrowserContext,
  release: () => Promise<void>,
  onClose: () => void,
): WebContext {
  const observation = observeContext(native);
  let closingContext: Promise<void> | undefined;
  const close = () =>
    (closingContext ??= execute(
      closing(observation.stop).pipe(
        Effect.ensuring(Effect.orDie(closing(release))),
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

function wrapBrowser(native: Browser, release: () => Promise<void>): WebBrowser {
  const contexts = new Set<WebContext>();
  let closingBrowser: Promise<void> | undefined;
  const close = () =>
    (closingBrowser ??= execute(
      Effect.gen(function* () {
        const outcomes = yield* Effect.forEach(contexts, (context) =>
          Effect.result(closing(() => context.close())),
        );
        for (const outcome of outcomes)
          if (Result.isFailure(outcome)) yield* Effect.fail(outcome.failure);
      }).pipe(Effect.ensuring(Effect.orDie(closing(release)))),
    ));
  const newContext = (options?: Parameters<WebBrowser['newContext']>[0]) =>
    execute(
      Effect.gen(function* () {
        if (options?.bodies)
          return yield* Effect.fail(new Error('Body capture unavailable: request, response'));
        if (closingBrowser) return yield* Effect.fail(new Error('Browser is closed'));
        const resource = yield* own(
          attempt(() => native.createBrowserContext()),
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
  return attempt(() => import('puppeteer-core')).pipe(
    Effect.mapError((error) => {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'ERR_MODULE_NOT_FOUND' &&
        error.message.includes('puppeteer-core')
      )
        return new Error('Install the optional peer: npm install puppeteer-core@26.0.0', {
          cause: error,
        });
      return error;
    }),
  );
}

function launchNative(peer: typeof Puppeteer, headless: boolean | undefined) {
  const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  return attempt(() =>
    peer.launch({
      protocol: 'webDriverBiDi',
      ...(executablePath ? { executablePath } : { channel: 'chrome' as const }),
      ...(headless === undefined ? {} : { headless }),
    }),
  ).pipe(
    Effect.mapError((error) =>
      error instanceof Error &&
      /executable|browser was not found|could not find/i.test(error.message)
        ? new Error(
            'Install Chrome explicitly or set PUPPETEER_EXECUTABLE_PATH to an installed Chromium executable; see https://pptr.dev/browsers-api',
            { cause: error },
          )
        : error,
    ),
  );
}

/** A Chromium-only driver. Install puppeteer-core and Chrome explicitly before launch. */
export function puppeteer(): WebDriver {
  return {
    name: 'puppeteer',
    bodyCapabilities,
    launch: (options, { signal }) =>
      execute(
        Effect.gen(function* () {
          if (options.browser && options.browser !== 'chromium')
            return yield* Effect.fail(
              new Error(`Puppeteer supports Chromium only, not ${options.browser}`),
            );
          const peer = yield* loadPeer();
          const resource = yield* own(launchNative(peer, options.headless), (browser: Browser) =>
            closing(() => browser.close()),
          );
          return wrapBrowser(resource.value, resource.close);
        }),
        signal,
      ),
  };
}
