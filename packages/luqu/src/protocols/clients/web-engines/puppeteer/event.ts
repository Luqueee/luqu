import { Effect } from 'effect';
import type {
  BrowserContext,
  HTTPRequest,
  HTTPResponse,
  Page,
  Target,
  TargetType,
} from 'puppeteer-core';
import { attempt } from '../../web/driver';
import type { RawWebEvent, ResourceKind } from '../../web/observation';
import { execute } from '../lifecycle';

class Events implements AsyncIterable<RawWebEvent> {
  private readonly queue: RawWebEvent[] = [];
  private readonly waiting: {
    resolve: (value: IteratorResult<RawWebEvent>) => void;
    reject: (error: unknown) => void;
  }[] = [];
  private failure: { error: unknown } | undefined;
  private ended = false;

  push(event: RawWebEvent): void {
    if (this.ended) return;
    const next = this.waiting.shift();
    if (next) next.resolve({ value: event, done: false });
    else this.queue.push(event);
  }

  end(): void {
    this.ended = true;
    for (const next of this.waiting.splice(0)) next.resolve({ value: undefined, done: true });
  }

  fail(error: unknown): void {
    if (this.ended) return;
    this.ended = true;
    this.failure = { error };
    for (const next of this.waiting.splice(0)) next.reject(error);
  }

  [Symbol.asyncIterator](): AsyncIterator<RawWebEvent> {
    return {
      next: () => {
        const event = this.queue.shift();
        if (event) return Promise.resolve({ value: event, done: false });
        if (this.failure) return Promise.reject(this.failure.error);
        if (this.ended) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve, reject) => this.waiting.push({ resolve, reject }));
      },
    };
  }
}

class Reporter {
  readonly events = new Events();
  private readonly ids = new WeakMap<HTTPRequest, string>();
  private serial = 0;

  private id(request: HTTPRequest): string {
    let value = this.ids.get(request);
    if (!value) {
      value = String(++this.serial);
      this.ids.set(request, value);
    }
    return value;
  }

  readonly request = (r: HTTPRequest): void => {
    const kind = r.resourceType();
    const resource: ResourceKind =
      kind === 'fetch' || kind === 'xhr' || kind === 'document' ? kind : 'other';
    this.events.push({
      kind: 'request',
      id: this.id(r),
      method: r.method(),
      url: r.url(),
      resource,
      headers: r.headers(),
    });
  };

  readonly response = (r: HTTPResponse): void => {
    const req = r.request();
    this.events.push({
      kind: 'response',
      id: this.id(req),
      method: req.method(),
      url: req.url(),
      status: r.status(),
      headers: r.headers(),
    });
  };

  readonly failed = (r: HTTPRequest): void => {
    this.events.push({
      kind: 'failed',
      id: this.id(r),
      method: r.method(),
      url: r.url(),
      error: r.failure()?.errorText ?? 'Request failed',
    });
  };

  readonly pageError = (error: unknown): void => {
    this.events.push({
      kind: 'pageerror',
      message: error instanceof Error ? error.message : String(error),
    });
  };
}

class PageObservers {
  private readonly pages = new Set<Page>();
  private readonly pending = new Set<Promise<void>>();
  private stopped = false;

  constructor(private readonly reporter: Reporter) {}

  readonly target = (target: Target): void => {
    const type: `${TargetType}` = target.type();
    if (type !== 'page') return;
    const task = target
      .page()
      .then((page) => this.attach(page))
      .catch((error: unknown) => this.reporter.events.fail(error));
    this.pending.add(task);
    void task.then(() => this.pending.delete(task));
  };

  private attach(page: Page | null): void {
    if (!page || this.stopped) return;
    this.pages.add(page);
    page.on('pageerror', this.reporter.pageError);
    page.once('close', () => {
      page.off('pageerror', this.reporter.pageError);
      this.pages.delete(page);
    });
  }

  stop() {
    const pages = this.pages;
    const pending = this.pending;
    const reporter = this.reporter;
    this.stopped = true;
    return Effect.gen(function* () {
      yield* Effect.forEach(pending, (task) => attempt(() => task), { discard: true });
      for (const page of pages) page.off('pageerror', reporter.pageError);
      pages.clear();
    });
  }
}

/** BiDi reports page requests at context scope, including popup navigations; worker traffic is not complete. */
export function observeContext(context: BrowserContext) {
  const reporter = new Reporter();
  const pages = new PageObservers(reporter);
  context.on('request', reporter.request);
  context.on('response', reporter.response);
  context.on('requestfailed', reporter.failed);
  context.on('targetcreated', pages.target);
  return {
    events: reporter.events,
    stop: () => {
      context.off('request', reporter.request);
      context.off('response', reporter.response);
      context.off('requestfailed', reporter.failed);
      context.off('targetcreated', pages.target);
      return execute(pages.stop());
    },
    end: () => reporter.events.end(),
  };
}
