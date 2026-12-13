import type { BrowserContext, Page, Request, Response } from 'playwright-core';
import type { RawWebEvent, ResourceKind } from '../../web/observation';

class Events implements AsyncIterable<RawWebEvent> {
  private readonly queue: RawWebEvent[] = [];
  private readonly waiting: {
    resolve: (value: IteratorResult<RawWebEvent>) => void;
    reject: (error: unknown) => void;
  }[] = [];
  private ended = false;
  private failure: { error: unknown } | undefined;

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
        const value = this.queue.shift();
        if (value) return Promise.resolve({ value, done: false });
        if (this.failure) return Promise.reject(this.failure.error);
        if (this.ended) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve, reject) => this.waiting.push({ resolve, reject }));
      },
    };
  }
}

class Reporter {
  readonly events = new Events();
  readonly ids = new WeakMap<Request, string>();
  private readonly pending = new Set<Promise<void>>();
  private readonly requests = new WeakMap<Request, Promise<void>>();
  private closing = false;
  private serial = 0;

  private enqueue(make: () => Promise<RawWebEvent>, request?: Request): void {
    const previous = request ? this.requests.get(request) : undefined;
    const task = (previous ?? Promise.resolve())
      .then(async () => this.events.push(await make()))
      .catch((error: unknown) => this.events.fail(error));
    if (request) this.requests.set(request, task);
    this.pending.add(task);
    void task.then(() => this.pending.delete(task));
  }

  headers(source: Request | Response) {
    const available = source.headers();
    return source.allHeaders().then(
      (headers) => (this.closing ? { headers, headersComplete: false as const } : { headers }),
      (error: unknown) => {
        if (
          this.closing &&
          error instanceof Error &&
          error.constructor.name === 'TargetClosedError'
        )
          return { headers: available, headersComplete: false as const };
        throw error;
      },
    );
  }

  stop(): Promise<void> {
    this.closing = true;
    return Promise.all(this.pending).then(() => undefined);
  }

  private id(request: Request): string {
    let value = this.ids.get(request);
    if (!value) {
      value = String(++this.serial);
      this.ids.set(request, value);
    }
    return value;
  }

  readonly request = (r: Request): void => {
    const kind = r.resourceType();
    const resource: ResourceKind =
      kind === 'fetch' || kind === 'xhr' || kind === 'document' ? kind : 'other';
    const headers = this.headers(r).then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
    const id = this.id(r);
    this.enqueue(async () => {
      const result = await headers;
      if ('error' in result) throw result.error;
      return {
        kind: 'request',
        id,
        method: r.method(),
        url: r.url(),
        resource,
        ...result.value,
      };
    }, r);
  };

  readonly response = (r: Response): void => {
    const req = r.request();
    const headers = this.headers(r).then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
    const id = this.id(req);
    this.enqueue(async () => {
      const result = await headers;
      if ('error' in result) throw result.error;
      return {
        kind: 'response',
        id,
        method: req.method(),
        url: req.url(),
        status: r.status(),
        ...result.value,
      };
    }, req);
  };

  readonly failed = (r: Request): void => {
    const event = {
      kind: 'failed' as const,
      id: this.id(r),
      method: r.method(),
      url: r.url(),
      error: r.failure()?.errorText ?? 'Request failed',
    };
    this.enqueue(async () => event, r);
  };

  readonly pageError = (error: Error): void => {
    this.enqueue(async () => ({ kind: 'pageerror', message: error.message }));
  };
}

/** Each request retains causal order; independent requests may complete observation out of order. */
export function observeContext(context: BrowserContext) {
  const reporter = new Reporter();
  const pages = new Set<Page>();
  const onPage = (page: Page) => {
    pages.add(page);
    page.on('pageerror', reporter.pageError);
    page.once('close', () => {
      page.off('pageerror', reporter.pageError);
      pages.delete(page);
    });
  };
  context.on('request', reporter.request);
  context.on('response', reporter.response);
  context.on('requestfailed', reporter.failed);
  context.on('page', onPage);
  return {
    events: reporter.events,
    stop: () => {
      context.off('request', reporter.request);
      context.off('response', reporter.response);
      context.off('requestfailed', reporter.failed);
      context.off('page', onPage);
      for (const page of pages) page.off('pageerror', reporter.pageError);
      pages.clear();
      return reporter.stop();
    },
    end: () => reporter.events.end(),
  };
}
