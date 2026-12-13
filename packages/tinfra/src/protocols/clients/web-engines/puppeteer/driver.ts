import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Effect, Result } from 'effect';
import type * as BrowserTools from '@puppeteer/browsers';
import type { BrowserPlatform } from '@puppeteer/browsers';
import type { Browser, BrowserContext } from 'puppeteer-core';
import type * as Puppeteer from 'puppeteer-core';
import { attempt } from '../../web/driver';
import type { WebBrowser, WebContext, WebDriver } from '../../web/driver';
import { observeContext } from './event';
import { closing, execute, own } from '../lifecycle';
import { chromeForTesting, loadBrowserTools } from '../shared/chrome-for-testing';
import { isExecutable, provisionChromium } from '../shared/provision';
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
        return new Error(
          'Missing Tinfra dependency "puppeteer-core"; repair your Tinfra installation',
          {
            cause: error,
          },
        );
      return error;
    }),
  );
}

function loadBrowserMetadata() {
  return Effect.gen(function* () {
    const browsers = yield* loadBrowserTools();
    const { PUPPETEER_REVISIONS } = yield* attempt(
      () => import('puppeteer-core/internal/revisions.js'),
    ).pipe(
      Effect.mapError(
        (cause) =>
          new Error('Missing Puppeteer revision metadata; repair your Tinfra installation', {
            cause,
          }),
      ),
    );
    return { browsers, buildId: PUPPETEER_REVISIONS.chrome };
  });
}

function systemChrome(browsers: typeof BrowserTools, platform: BrowserPlatform, buildId: string) {
  return Effect.gen(function* () {
    const system = yield* Effect.try({
      try: () =>
        browsers.computeSystemExecutablePath({
          browser: browsers.Browser.CHROME,
          platform,
          channel: browsers.ChromeReleaseChannel.STABLE,
        }),
      catch: () => undefined,
    }).pipe(Effect.orElseSucceed(() => undefined));
    if (!system || !(yield* isExecutable(system))) return undefined;
    const version = yield* Effect.tryPromise({
      try: (signal) => promisify(execFile)(system, ['--version'], { signal, timeout: 5000 }),
      catch: () => undefined,
    }).pipe(Effect.orElseSucceed(() => undefined));
    return version?.stdout.trim().split(/\s+/).at(-1) === buildId ? system : undefined;
  });
}

function chromiumExecutable() {
  return Effect.gen(function* () {
    const explicit = process.env.PUPPETEER_EXECUTABLE_PATH;
    if (explicit !== undefined) {
      if (!(yield* isExecutable(explicit)))
        return yield* Effect.fail(new Error(`Invalid PUPPETEER_EXECUTABLE_PATH: ${explicit}`));
      return explicit;
    }

    const { browsers, buildId } = yield* loadBrowserMetadata();
    const platform = browsers.detectBrowserPlatform();
    if (!platform)
      return yield* Effect.fail(
        new Error(
          `Puppeteer Chrome is unsupported on ${process.platform}/${process.arch}; install a compatible browser and set PUPPETEER_EXECUTABLE_PATH`,
        ),
      );
    const { executable, install } = chromeForTesting(browsers, platform, buildId);
    const cached = executable(
      process.env.PUPPETEER_CACHE_DIR || join(homedir(), '.cache', 'puppeteer'),
    );
    if (yield* isExecutable(cached)) return cached;

    const system = yield* systemChrome(browsers, platform, buildId);
    if (system) return system;

    return yield* provisionChromium({
      key: `puppeteer-${buildId}-${platform}-${process.arch}`,
      executable,
      install,
    }).pipe(
      Effect.mapError(
        (cause) =>
          new Error(
            'Could not provision Puppeteer Chrome; check network access and platform support, or set PUPPETEER_EXECUTABLE_PATH',
            { cause },
          ),
      ),
    );
  });
}

function launchNative(
  peer: typeof Puppeteer,
  headless: boolean | undefined,
  executablePath: string,
) {
  return attempt(() =>
    peer.launch({
      protocol: 'webDriverBiDi',
      executablePath,
      ...(headless === undefined ? {} : { headless }),
    }),
  ).pipe(
    Effect.mapError((error) =>
      error instanceof Error && /shared librar|error while loading/i.test(error.message)
        ? new Error(
            'Puppeteer Chrome requires missing OS libraries; install the vendor prerequisites for your system',
            { cause: error },
          )
        : process.env.PUPPETEER_EXECUTABLE_PATH !== undefined
          ? new Error(
              `Could not launch Puppeteer Chrome at PUPPETEER_EXECUTABLE_PATH: ${executablePath}`,
              { cause: error },
            )
          : error,
    ),
  );
}

/** A Chromium-only driver; the SDK and browser are loaded only at launch. */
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
          const executablePath = yield* chromiumExecutable();
          const resource = yield* own(
            launchNative(peer, options.headless, executablePath),
            (browser: Browser) => closing(() => browser.close()),
          );
          return wrapBrowser(resource.value, resource.close);
        }),
        signal,
      ),
  };
}
