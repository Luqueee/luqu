import { Effect } from 'effect';
import type { Scope } from 'effect';
import type { ElementHandle, Frame, Page, SerializedAXNode } from 'puppeteer-core';
import { attempt, pageEnumeration } from '../../driver';
import type { Locator, WebElement, WebPage, WebPageFacts } from '../../driver';
import { execute } from '../lifecycle';
const normalize = (value: string) => value.replace(/\s+/g, ' ').trim();
const matches = (value: string, search: string, exact = false) => {
  const actual = normalize(value);
  const expected = normalize(search);
  return exact ? actual === expected : actual.toLowerCase().includes(expected.toLowerCase());
};

function ownElement<A extends ElementHandle<Node> | null>(acquire: () => Promise<A>) {
  return Effect.acquireRelease(attempt(acquire), (handle) =>
    handle ? Effect.orDie(attempt(() => handle.dispose())) : Effect.void,
  );
}
type DomLocator = Extract<Locator, { by: 'text' | 'testId' | 'label' }>;

function scanDom(query: DomLocator): Element[] {
  const found = new Set<Element>();
  const expected = (
    query.by === 'testId' ? query.id : query.by === 'text' ? query.text : query.label
  )
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const containsText = (node: Element) => {
    const text =
      node instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(node.type)
        ? node.value
        : (node.textContent ?? '');
    return text.replace(/\s+/g, ' ').trim().toLowerCase().includes(expected);
  };
  const textMatch = (node: Element) =>
    !node.matches('script, style, noscript, head') &&
    containsText(node) &&
    !Array.from(node.children).some(containsText);
  const collect = (node: Element) => {
    if (query.by === 'testId' && node.getAttribute('data-testid') === query.id) found.add(node);
    if (query.by === 'text' && textMatch(node)) found.add(node);
    if (query.by !== 'label' || !(node instanceof HTMLLabelElement)) return;
    const control = node.control;
    if (control && containsText(node)) found.add(control);
  };
  const visit = (root: Document | ShadowRoot) => {
    for (const node of root.querySelectorAll('*')) {
      collect(node);
      if (node.shadowRoot) visit(node.shadowRoot);
    }
  };
  visit(document);
  return Array.from(found);
}

function domCandidates(frame: Frame, locator: DomLocator) {
  return Effect.gen(function* () {
    const array = yield* Effect.acquireRelease(
      attempt(() => frame.evaluateHandle(scanDom, locator)),
      (handle) => Effect.orDie(attempt(() => handle.dispose())),
    );
    const properties = yield* Effect.acquireRelease(
      attempt(() => array.getProperties()),
      (handles) =>
        Effect.orDie(
          Effect.forEach(handles.values(), (handle) => attempt(() => handle.dispose()), {
            discard: true,
          }),
        ),
    );
    const found: ElementHandle<Node>[] = [];
    for (const handle of properties.values()) {
      const candidate = handle.asElement();
      if (!candidate) return yield* Effect.fail(new Error('Locator returned a non-element'));
      found.push(candidate);
    }
    return found;
  });
}

function uniqueCandidates(found: ElementHandle<Node>[]) {
  return Effect.gen(function* () {
    const unique: ElementHandle<Node>[] = [];
    const frames = new Set(found.map((handle) => handle.frame));
    for (const frame of frames) {
      const handles = found.filter((handle) => handle.frame === frame);
      if (handles.length === 1 && handles[0]) {
        unique.push(handles[0]);
        continue;
      }
      const indexes = yield* attempt(() =>
        frame.evaluate(
          (...nodes) => {
            const seen = new Set<Node>();
            return nodes.map((node) => {
              if (seen.has(node)) return false;
              seen.add(node);
              return true;
            });
          },
          ...handles,
        ),
      );
      for (const [index, handle] of handles.entries()) if (indexes[index]) unique.push(handle);
    }
    return unique;
  });
}

function axMatches(node: SerializedAXNode, locator: Locator): boolean {
  if (locator.by === 'role')
    return (
      node.role === (locator.role === 'img' ? 'image' : locator.role) &&
      (locator.name === undefined || matches(node.name ?? '', locator.name, locator.exact))
    );
  return locator.by === 'label' && !!node.name && matches(node.name, locator.label);
}

function axCandidates(
  node: SerializedAXNode,
  locator: Locator,
  found: ElementHandle<Node>[],
): Effect.Effect<void, unknown, Scope.Scope> {
  return Effect.gen(function* () {
    if (axMatches(node, locator)) {
      const handle = yield* ownElement(() => node.elementHandle());
      if (
        handle &&
        (locator.by !== 'label' ||
          (yield* attempt(() =>
            handle.evaluate((el) => el.matches('[aria-label], [aria-labelledby]')),
          )))
      )
        found.push(handle);
    }
    for (const child of node.children ?? []) yield* axCandidates(child, locator, found);
  });
}

function candidates(page: Page, frame: Frame, locator: Locator) {
  return Effect.gen(function* () {
    if (locator.by === 'testId' || locator.by === 'text')
      return yield* domCandidates(frame, locator);
    const root =
      frame === page.mainFrame()
        ? yield* attempt(() =>
            page.accessibility.snapshot({ interestingOnly: false, includeIframes: true }),
          )
        : null;
    const found: ElementHandle<Node>[] = [];
    if (root) yield* axCandidates(root, locator, found);
    if (locator.by === 'label') found.push(...(yield* domCandidates(frame, locator)));
    return found;
  });
}

function findCandidates(page: Page, locator: Locator) {
  return Effect.gen(function* () {
    const found: ElementHandle<Node>[] = [];
    for (const frame of page.frames()) found.push(...(yield* candidates(page, frame, locator)));
    return yield* uniqueCandidates(found);
  });
}

function searchOnce<T>(
  target: { page: Page; locator: Locator },
  deadline: number,
  action: (handle: ElementHandle, timeout: number) => Promise<T>,
  accept?: (value: T) => boolean,
) {
  return Effect.scoped(
    Effect.gen(function* () {
      const found = yield* findCandidates(target.page, target.locator);
      if (Date.now() >= deadline) return yield* Effect.fail(new Error('Locator timed out'));
      if (found.length > 1)
        return yield* Effect.fail(new Error('Locator resolved to multiple elements'));
      const first = found[0];
      if (!first) return { found: false as const };
      const candidate = yield* ownElement(() =>
        first.evaluateHandle((node) => {
          if (!(node instanceof Element)) throw new Error('Locator returned a non-element');
          return node;
        }),
      );
      if (Date.now() >= deadline) return yield* Effect.fail(new Error('Locator timed out'));
      const remaining = deadline === Infinity ? 0 : Math.max(1, deadline - Date.now());
      const value = yield* attempt(() => action(candidate, remaining));
      return accept && !accept(value) ? { found: false as const } : { found: true as const, value };
    }),
  );
}

function use<T>(
  target: { page: Page; locator: Locator },
  options: { readonly timeoutMs?: number } | undefined,
  action: (handle: ElementHandle, timeout: number) => Promise<T>,
  accept?: (value: T) => boolean,
): Promise<T> {
  const timeout = options?.timeoutMs ?? 30_000;
  const deadline = timeout === 0 ? Infinity : Date.now() + timeout;
  const search = (): Effect.Effect<T, unknown> =>
    Effect.gen(function* () {
      const result = yield* searchOnce(target, deadline, action, accept);
      if (result.found) return result.value;
      if (Date.now() >= deadline)
        return yield* Effect.fail(new Error(`Locator timed out after ${timeout}ms`));
      yield* Effect.sleep(Math.min(50, deadline - Date.now()));
      return yield* search();
    });
  if (timeout === 0) return execute(search());
  return execute(
    Effect.timeoutOrElse(search(), {
      duration: timeout,
      orElse: () => Effect.fail(new Error(`Locator timed out after ${timeout}ms`)),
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
        attempt(() => page.evaluate<[], () => WebPageFacts>(pageEnumeration(limits))).pipe(
          Effect.onInterrupt(() => Effect.ignore(attempt(() => page.close()))),
        ),
        options?.signal,
      ),
    url: () => page.url(),
  };
}
