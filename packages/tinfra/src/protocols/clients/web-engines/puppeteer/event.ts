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
import type { RawRequest, RawWebEvent, ResourceKind } from '../../web/observation';
import { Events, execute } from '../lifecycle';

interface BidiHeader {
  readonly name: string;
  readonly value: { readonly value: string };
}

/** The part of a BiDi `network.responseStarted|Completed` event the hop needs. */
interface BidiResponseEvent {
  readonly redirectCount: number;
  readonly request: {
    readonly request: string;
    readonly url: string;
    readonly method: string;
    readonly headers: readonly BidiHeader[];
    readonly 'goog:resourceType'?: string;
  };
  readonly response: {
    readonly status: number;
    readonly statusText: string;
    readonly headers: readonly BidiHeader[];
  };
}

interface BidiConnection {
  on(event: string, listener: (params: BidiResponseEvent) => void): unknown;
  off(event: string, listener: (params: BidiResponseEvent) => void): unknown;
}

/** Chains kept per context; a chain's events arrive within moments of its request. */
const MAX_CHAINS = 1024;

const REDIRECT_PHRASES: Record<string, number> = {
  'Moved Permanently': 301,
  Found: 302,
  'See Other': 303,
  'Temporary Redirect': 307,
  'Permanent Redirect': 308,
};

/** Chrome may give a redirect the next hop's 2xx while keeping its reason phrase and `Location`. */
export function responseStatus(status: number, statusText: string, location: unknown): number {
  const redirect = REDIRECT_PHRASES[statusText];
  return status >= 200 && status < 300 && location !== undefined && redirect ? redirect : status;
}

function resourceKind(type: string): ResourceKind {
  return type === 'fetch' || type === 'xhr' || type === 'document' ? type : 'other';
}

function headers(list: readonly BidiHeader[]): RawRequest['headers'] {
  const record: Record<string, string> = {};
  for (const header of list) record[header.name.toLowerCase()] = header.value.value;
  return record;
}

/** The BiDi id shared by every hop of a request; Puppeteer keeps it on the request but does not type it. */
function bidiId(request: HTTPRequest): string {
  const id: unknown = Reflect.get(request, 'id');
  if (typeof id !== 'string')
    throw new Error('Puppeteer exposes no BiDi request id; update Tinfra');
  return id;
}

function isConnection(value: unknown): value is BidiConnection {
  return typeof value === 'object' && value !== null && 'on' in value && 'off' in value;
}

/** The browser-wide BiDi connection, the only source of raw network events; Puppeteer does not type it. */
function bidiConnection(context: BrowserContext): BidiConnection {
  const connection: unknown = Reflect.get(context.browser(), 'connection');
  if (!isConnection(connection))
    throw new Error('Puppeteer exposes no BiDi connection; update Tinfra');
  return connection;
}

/**
 * Chrome occasionally sends `responseStarted` and `responseCompleted` for a redirect hop without
 * its `beforeRequestSent`. Puppeteer creates a hop only from that event, so this rebuilds the hop's
 * request and response from its response events.
 */
export class RedirectHops {
  /** Per BiDi request id: the last hop seen and, when synthesized, its id and whether it responded. */
  private readonly chains = new Map<string, { hop: number; id?: string; responded?: boolean }>();

  constructor(
    private readonly emit: (event: RawWebEvent) => void,
    private readonly nextId: () => string,
  ) {}

  requested(key: string, hop: number): void {
    this.chains.delete(key);
    this.chains.set(key, { hop });
    const oldest = this.chains.size > MAX_CHAINS ? this.chains.keys().next() : undefined;
    if (oldest && !oldest.done) this.chains.delete(oldest.value);
  }

  readonly observe = (event: BidiResponseEvent): void => {
    const chain = this.chains.get(event.request.request);
    if (!chain) return; // not a chain this context reported
    const { method, url } = event.request;
    if (event.redirectCount > chain.hop) {
      chain.hop = event.redirectCount;
      chain.id = this.nextId();
      chain.responded = false;
      const resource = resourceKind((event.request['goog:resourceType'] ?? '').toLowerCase());
      this.emit({
        kind: 'request',
        id: chain.id,
        method,
        url,
        resource,
        headers: headers(event.request.headers),
      });
    }
    if (chain.id === undefined || chain.responded || event.redirectCount !== chain.hop) return;
    chain.responded = true;
    const { status, statusText } = event.response;
    const responseHeaders = headers(event.response.headers);
    const code = responseStatus(status, statusText, responseHeaders.location);
    this.emit({
      kind: 'response',
      id: chain.id,
      method,
      url,
      status: code,
      headers: responseHeaders,
    });
  };
}

class Reporter {
  readonly events = new Events();
  private readonly ids = new WeakMap<HTTPRequest, string>();
  private serial = 0;
  readonly hops = new RedirectHops(
    (event) => this.events.push(event),
    () => this.nextId(),
  );

  private nextId(): string {
    return String(++this.serial);
  }

  private id(request: HTTPRequest): string {
    let value = this.ids.get(request);
    if (!value) {
      value = this.nextId();
      this.ids.set(request, value);
    }
    return value;
  }

  readonly request = (r: HTTPRequest): void => {
    this.hops.requested(bidiId(r), r.redirectChain().length);
    this.events.push({
      kind: 'request',
      id: this.id(r),
      method: r.method(),
      url: r.url(),
      resource: resourceKind(r.resourceType()),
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
      status: responseStatus(r.status(), r.statusText(), r.headers().location),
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
  const connection = bidiConnection(context);
  context.on('request', reporter.request);
  context.on('response', reporter.response);
  context.on('requestfailed', reporter.failed);
  context.on('targetcreated', pages.target);
  connection.on('network.responseStarted', reporter.hops.observe);
  connection.on('network.responseCompleted', reporter.hops.observe);
  return {
    events: reporter.events,
    stop: () => {
      context.off('request', reporter.request);
      context.off('response', reporter.response);
      context.off('requestfailed', reporter.failed);
      context.off('targetcreated', pages.target);
      connection.off('network.responseStarted', reporter.hops.observe);
      connection.off('network.responseCompleted', reporter.hops.observe);
      return execute(pages.stop());
    },
    end: () => reporter.events.end(),
  };
}
