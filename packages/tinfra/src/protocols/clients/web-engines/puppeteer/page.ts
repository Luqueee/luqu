import { Effect } from 'effect';
import type { Page } from 'puppeteer-core';
import { attempt, InconclusiveDiscovery, pageEnumeration, semanticFacts } from '../../web/driver';
import type { Locator, WebElement, WebPage, WebPageFacts } from '../../web/driver';
import { execute } from '../lifecycle';
import { semanticSession } from '../shared/chromium-semantic';
import { ariaCandidates, use } from './locators';

function enumerate(page: Page, limits: Parameters<WebPage['enumerate']>[0]) {
  return Effect.scoped(
    Effect.gen(function* () {
      if (page.frames().length !== 1)
        return yield* Effect.fail(
          new InconclusiveDiscovery('Discovery cannot establish uniqueness across frames.'),
        );
      const links = yield* attempt(() =>
        page.evaluate<[], () => Pick<WebPageFacts, 'links' | 'linksTruncated'>>(
          pageEnumeration(limits),
        ),
      );
      const session = yield* Effect.acquireRelease(
        attempt(() => page.createCDPSession()),
        (value) => Effect.ignore(attempt(() => value.detach())),
      );
      const semantics = yield* semanticFacts(
        semanticSession(session, limits.elements),
        limits.elements,
        ({ role, name }) =>
          execute(
            Effect.scoped(
              Effect.gen(function* () {
                let count = 0;
                for (const frame of page.frames())
                  count += (yield* ariaCandidates(frame, role, name)).length;
                return count;
              }),
            ),
          ),
      );
      if (page.frames().length !== 1)
        return yield* Effect.fail(
          new InconclusiveDiscovery('Discovery cannot establish uniqueness across frames.'),
        );
      return { ...links, ...semantics };
    }),
  );
}
function element(page: Page, locator: Locator): WebElement {
  const target = { page, locator };
  return {
    click: (options) =>
      use(target, options, (handle, timeout) => handle.asLocator().setTimeout(timeout).click()),
    fill: (value, options) =>
      use(target, options, (handle, timeout) => handle.asLocator().setTimeout(timeout).fill(value)),
    text: (options) =>
      use(target, options, (handle) =>
        handle.evaluate((node) => {
          if (!(node instanceof HTMLElement)) throw new Error('Element has no innerText');
          return node.innerText;
        }),
      ),
    waitFor: async (options) => {
      await use(target, options, (handle) => handle.evaluate((node) => node.isConnected), Boolean);
    },
  };
}

export function wrapPage(page: Page): WebPage {
  return {
    native: page,
    goto: (url, options) =>
      execute(
        attempt(() => page.goto(url)).pipe(
          Effect.asVoid,
          Effect.onInterrupt(() => Effect.ignore(attempt(() => page.close()))),
        ),
        options?.signal,
      ),
    locate: (locator) => element(page, locator),
    enumerate: (limits, options) =>
      execute(
        enumerate(page, limits).pipe(
          Effect.mapError((error) =>
            error instanceof InconclusiveDiscovery
              ? error
              : new InconclusiveDiscovery('Native browser semantics could not be established.'),
          ),
          Effect.onInterrupt(() => Effect.ignore(attempt(() => page.close()))),
        ),
        options?.signal,
      ),
    url: () => page.url(),
  };
}
