import { Effect, Result } from 'effect';
import type { WebDiscoveryDiagnostic, WebEvidence } from '@luqu/discovery';
import type { WebContext, WebDriver, WebPage, WebPageFacts } from '../driver';
import type { WebObservationNotice } from './model';

interface Crawl {
  readonly notice: WebObservationNotice;
  readonly evidence: WebEvidence[];
  readonly diagnostics: WebDiscoveryDiagnostic[];
  readonly queue: { url: string; depth: number }[];
  readonly seen: Set<string>;
}
/** Public evidence never contains URL credentials, query parameters, or fragments. */
export function publicUrl(raw: string): string {
  const url = new URL(raw);
  url.username = '';
  url.password = '';
  url.search = '';
  url.hash = '';
  return url.href;
}

function visitKey(raw: string): string {
  const url = new URL(raw);
  url.hash = '';
  return url.href;
}

function diagnostic(crawl: Crawl, code: string, message: string, source?: string): void {
  crawl.diagnostics.push({
    code,
    message,
    ...(source === undefined ? {} : { source: publicUrl(source) }),
  });
}

function parseLink(crawl: Crawl, url: string, link: string): URL | undefined {
  let next: URL;
  try {
    next = new URL(link, url);
  } catch {
    diagnostic(crawl, 'WEB-LINK-INVALID', 'An invalid link was omitted.', url);
    return undefined;
  }
  if (next.username || next.password || (next.protocol !== 'http:' && next.protocol !== 'https:')) {
    diagnostic(
      crawl,
      'WEB-LINK-INVALID',
      'A link with an unsupported scheme or credentials was omitted.',
      url,
    );
    return undefined;
  }
  return next;
}

function recordLink(crawl: Crawl, url: string, depth: number, link: string): void {
  const next = parseLink(crawl, url, link);
  if (!next) return;
  const source = publicUrl(url);
  crawl.evidence.push({
    kind: 'link',
    subject: `${source}#link-${crawl.evidence.length}`,
    value: publicUrl(next.href),
    provenance: { kind: 'observed', source },
  });
  if (next.origin !== new URL(crawl.notice.target).origin) {
    diagnostic(crawl, 'WEB-EXTERNAL-LINK', 'An external link was not explored.', url);
    return;
  }
  const destination = next.href;
  const key = visitKey(destination);
  if (crawl.seen.has(key)) return;
  crawl.seen.add(key);
  if (depth >= crawl.notice.limits.depth) {
    diagnostic(crawl, 'WEB-DEPTH-LIMIT', 'A link exceeded the traversal depth.', url);
    return;
  }
  crawl.queue.push({ url: destination, depth: depth + 1 });
}

function recordFacts(crawl: Crawl, url: string, depth: number, facts: WebPageFacts): void {
  diagnostic(
    crawl,
    'WEB-SEMANTICS-INCOMPLETE',
    'Only a subset of native controls and explicit roles is enumerated; unsupported names and dynamic content may be missing.',
    url,
  );
  const source = publicUrl(url);
  const subject = `${source}#page-${crawl.evidence.length}`;
  crawl.evidence.push({
    kind: 'page',
    subject,
    value: true,
    provenance: { kind: 'observed', source },
  });
  facts.elements.forEach((element, index) => {
    crawl.evidence.push({
      kind: 'element',
      subject: `${subject}-element-${index}`,
      value: { role: element.role, name: element.name },
      provenance: { kind: 'observed', source },
    });
  });
  if (facts.elementsTruncated)
    diagnostic(crawl, 'WEB-ELEMENT-LIMIT', 'Element limit reached.', url);
  if (facts.linksTruncated) diagnostic(crawl, 'WEB-LINK-LIMIT', 'Link limit reached.', url);
  for (const link of facts.links) recordLink(crawl, url, depth, link);
}

function visit(crawl: Crawl, page: WebPage, item: { url: string; depth: number }) {
  return Effect.gen(function* () {
    const navigation = yield* Effect.result(
      Effect.tryPromise({
        try: (signal) => page.goto(item.url, { signal }),
        catch: (error) => error,
      }),
    );
    if (Result.isFailure(navigation)) {
      diagnostic(
        crawl,
        'WEB-NAVIGATION-ERROR',
        'Navigation failed; coverage is incomplete.',
        item.url,
      );
      return;
    }
    const url = page.url();
    if (new URL(url).origin !== new URL(crawl.notice.target).origin) {
      diagnostic(
        crawl,
        'WEB-EXTERNAL-REDIRECT',
        'Navigation reached an external origin; it was not inspected.',
        url,
      );
      return;
    }
    crawl.seen.add(visitKey(url));
    const facts = yield* Effect.result(
      Effect.tryPromise({
        try: (signal) =>
          page.enumerate(
            { elements: crawl.notice.limits.elements, links: crawl.notice.limits.links },
            { signal },
          ),
        catch: (error) => error,
      }),
    );
    if (Result.isFailure(facts)) {
      diagnostic(
        crawl,
        'WEB-ENUMERATION-ERROR',
        'Page enumeration failed; coverage is incomplete.',
        url,
      );
      return;
    }
    recordFacts(crawl, url, item.depth, facts.success);
  });
}

function drainEvents(context: WebContext) {
  return Effect.ignore(
    Effect.tryPromise(async () => {
      const events = context.events[Symbol.asyncIterator]();
      while (!(await events.next()).done) {
        // Drain observations until the context closes.
      }
    }),
  );
}

export function crawlWeb(driver: WebDriver, notice: WebObservationNotice, target: string) {
  const crawl: Crawl = {
    notice,
    evidence: [],
    diagnostics: [],
    queue: [{ url: new URL(target).href, depth: 0 }],
    seen: new Set([visitKey(target)]),
  };
  const run = Effect.scoped(
    Effect.gen(function* () {
      const browser = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: (signal) => driver.launch({}, { signal }),
          catch: (error) => error,
        }),
        (value) => Effect.ignore(Effect.tryPromise(() => value.close())),
        { interruptible: true },
      );
      const context = yield* Effect.acquireRelease(
        Effect.tryPromise(() => browser.newContext()),
        (value) => Effect.ignore(Effect.tryPromise(() => value.close())),
      );
      yield* Effect.forkScoped(drainEvents(context));
      const page = yield* Effect.tryPromise(() => context.newPage());
      let count = 0;
      while (crawl.queue.length && count < notice.limits.pages) {
        const item = crawl.queue.shift();
        if (!item) break;
        count += 1;
        yield* visit(crawl, page, item);
      }
      if (crawl.queue.length) diagnostic(crawl, 'WEB-PAGE-LIMIT', 'Page limit reached.');
    }),
  );
  return run.pipe(
    Effect.timeoutOrElse({
      duration: notice.limits.timeMs,
      orElse: () => Effect.sync(() => diagnostic(crawl, 'WEB-TIME-LIMIT', 'Time limit reached.')),
    }),
    Effect.as(crawl),
  );
}
