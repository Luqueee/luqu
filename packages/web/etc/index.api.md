# Public API: @luqu/web

<!-- Changes require maintainer review. -->

## Exports

````text
/** Optional inputs that switch on the checks that need them; without one the check is not listed. */
export interface WebConformanceOptions {
    /** Makes the page perform one request the driver reports, for example by navigating to a fixture. */
    readonly exercise?: (page: WebPage) => Promise<void>;
    /** Enables real-page navigation, semantic locator and observation checks. */
    readonly fixture?: WebConformanceFixture;
    /** How many browsers, contexts or processes the driver still holds open. */
    readonly openResources?: () => number | Promise<number>;
    /** How long the checks wait for events to end; defaults to 5000. */
    readonly timeoutMs?: number;
}

/**
 * The checks every {@link WebDriver} must pass: idempotent close, events that end with their
 * context, launches that reject once aborted, and, when the options allow it, events that stay in
 * their context and nothing left open after an aborted launch.
 *
 * @param driver - The driver under test.
 * @param options - What switches on the checks that need a page or a resource count.
 * @returns Checks to run one by one from your test runner; each rejects naming the rule it broke.
 * @remarks The fixture enables real-page checks; it is optional for browser-free drivers.
 * @example
 * ```ts
 * for (const check of runWebDriverConformance(driver)) it(check.name, () => check.run());
 * ```
 */
export declare function runWebDriverConformance(driver: WebDriver, options?: WebConformanceOptions): readonly WebConformanceCheck[];

/**
 * URL of a page containing a "Name" labelled input, a "Send request" button,
 * a `result` test id and "Ready" text. Clicking the button sends a GET to
 * `/api/conformance` and changes the result text to the input's value.
 */
export interface WebConformanceFixture {
    readonly url: string;
}

/** One check of the conformance suite. */
export interface WebConformanceCheck {
    readonly name: string;
    /** Rejects with a message that names the rule the driver broke. */
    run(): Promise<void>;
}

/**
 * How an element is found. Prefer them in this order: role and accessible name, label, test
 * identifier, text. Raw CSS and positional selectors are deliberately not part of the port.
 */
export type Locator = {
    readonly by: 'role';
    readonly role: string;
    readonly name?: string;
    readonly exact?: boolean;
} | {
    readonly by: 'label';
    readonly label: string;
} | {
    readonly by: 'testId';
    readonly id: string;
} | {
    readonly by: 'text';
    readonly text: string;
};

/** Bounds how long an action waits for its element. */
export interface ElementOptions {
    readonly timeoutMs?: number;
}

/** One element, found when an action runs, not when the locator is made. */
export interface WebElement {
    click(options?: ElementOptions): Promise<void>;
    fill(value: string, options?: ElementOptions): Promise<void>;
    text(options?: ElementOptions): Promise<string>;
    /** Resolves when the element is on the page. */
    waitFor(options?: ElementOptions): Promise<void>;
}

/** One page of a context. */
export interface WebPage<Native = unknown> {
    /** The driver's own page object, for what the port does not offer. */
    readonly native: Native;
    /** @param url - Absolute. */
    goto(url: string, options?: {
        readonly signal?: AbortSignal;
    }): Promise<void>;
    locate(locator: Locator): WebElement;
    url(): string;
}

/** Whether the driver can collect each body direction within a strict bound. */
export interface BodyCapabilities {
    readonly request: boolean;
    readonly response: boolean;
}

/** Body collection requested for a context; omitted means no bodies are collected. */
export interface WebContextOptions {
    readonly bodies?: {
        readonly maxBytes: number;
    };
}

/**
 * An isolated browser session: cookies, storage and observed events belong to it alone.
 *
 * Closing it closes its pages and ends `events`, after delivering what was already observed.
 */
export interface WebContext<Native = unknown> extends AsyncDisposable {
    /** Events from the moment the context exists, even if nobody iterates yet. */
    readonly events: AsyncIterable<RawWebEvent>;
    newPage(): Promise<WebPage<Native>>;
    /** Idempotent. */
    close(): Promise<void>;
}

export interface WebBrowser<Native = unknown> extends AsyncDisposable {
    readonly bodyCapabilities: BodyCapabilities;
    newContext(options?: WebContextOptions): Promise<WebContext<Native>>;
    /** Idempotent; also closes every context left open. */
    close(): Promise<void>;
}

/** What a driver may be asked to launch; it rejects what it does not support. */
export interface LaunchOptions {
    readonly browser?: 'chromium' | 'firefox' | 'webkit';
    readonly headless?: boolean;
}

/** A browser technology, as a value: Luqu never imports one. */
export interface WebDriver<Native = unknown> {
    readonly name: string;
    readonly bodyCapabilities: BodyCapabilities;
    /**
     * Starts a browser.
     *
     * @throws When `signal` aborts, with nothing left running.
     */
    launch(options: LaunchOptions, context: {
        readonly signal: AbortSignal;
    }): Promise<WebBrowser<Native>>;
}

/**
 * A Playwright driver; the optional peer and browser are loaded only at launch.
 * Aborting navigation closes the native page to stop it.
 */
export declare function playwright(): WebDriver;

/** A Chromium-only driver. Install puppeteer-core and Chrome explicitly before launch. */
export declare function puppeteer(): WebDriver;

/** What a request log keeps. */
export interface ObserveOptions {
    /** Most events kept; the oldest are discarded and counted in `dropped`. Defaults to 1000. */
    readonly capacity?: number;
    /** Keep bodies, cut to this many bytes. Bodies are not kept unless this is set. */
    readonly bodies?: {
        readonly maxBytes: number;
    };
}

/** Which requests {@link RequestLog.find} returns; every field given must match. */
export interface RequestMatch {
    /** Compared without regard to case. */
    readonly method?: string;
    /** A string must equal the whole URL. */
    readonly url?: string | RegExp;
    readonly resource?: ResourceKind;
}

/** What a context's browser was seen doing, oldest first. */
export interface RequestLog {
    /** Events discarded because the log was full. */
    readonly dropped: number;
    /** Every kept event. */
    events(): readonly WebEvent[];
    /** The kept requests that match, oldest first; empty when nothing does. */
    find(match?: RequestMatch): readonly RequestEvent[];
}

/** Header names and values as the browser reported them. */
export type Headers = Readonly<Record<string, string>>;

/** What kind of request the browser made. */
export type ResourceKind = 'fetch' | 'xhr' | 'document' | 'other';

/** A request, as a driver reports it. */
export interface RawRequest {
    readonly kind: 'request';
    /** Unique per request within a context; the response and failure of the request carry it too. */
    readonly id: string;
    readonly method: string;
    readonly url: string;
    readonly resource: ResourceKind;
    readonly headers: Headers;
    /** False when closure may have prevented complete headers; absent means complete. */
    readonly headersComplete?: false;
    readonly body?: Uint8Array;
}

/** A response, as a driver reports it. */
export interface RawResponse {
    readonly kind: 'response';
    readonly id: string;
    readonly method: string;
    readonly url: string;
    readonly status: number;
    readonly headers: Headers;
    /** False when closure may have prevented complete headers; absent means complete. */
    readonly headersComplete?: false;
    readonly body?: Uint8Array;
}

/** A request that failed before any response, as a driver reports it. */
export interface RawFailure {
    readonly kind: 'failed';
    readonly id: string;
    readonly method: string;
    readonly url: string;
    readonly error: string;
}

/** An error thrown inside the page, as a driver reports it. */
export interface RawPageError {
    readonly kind: 'pageerror';
    readonly message: string;
}

/** What a driver emits on a context: no sequence number, no redaction, no evidence label yet. */
export type RawWebEvent = RawRequest | RawResponse | RawFailure | RawPageError;

/** A body kept because the log was asked to, cut to its limit. */
export interface ObservedBody {
    readonly bytes: Uint8Array;
    /** The browser sent more bytes than the configured limit. */
    readonly truncated: boolean;
}

export interface RequestEvent extends Stamp, Omit<RawRequest, 'body'> {
    readonly body?: ObservedBody;
}

export interface ResponseEvent extends Stamp, Omit<RawResponse, 'body'> {
    readonly body?: ObservedBody;
}

export interface FailedEvent extends Stamp, RawFailure {
}

export interface PageErrorEvent extends Stamp, RawPageError {
}

/** What the log exposes: redacted, stamped, and with bodies only if the log was asked to keep them. */
export type WebEvent = RequestEvent | ResponseEvent | FailedEvent | PageErrorEvent;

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
 * luqu.value('browser', () => launch(driver), { scope: 'session' });
 * ```
 */
export declare function launch<Native>(driver: WebDriver<Native>, settings?: LaunchSettings): Promise<LaunchedBrowser<Native>>;

/** How to open a page. */
export interface PageOptions {
    /** Where relative navigation starts; every `goto` path is resolved against it. */
    readonly baseUrl: string;
    /** What the page's request log keeps. */
    readonly observe?: ObserveOptions;
}

/** A page in a context of its own, with the log of what its browser sent. */
export interface ObservedPage<Native = unknown> extends AsyncDisposable {
    readonly bodyCapabilities: WebBrowser['bodyCapabilities'];
    /** The driver's own page object. */
    readonly native: Native;
    readonly requests: RequestLog;
    /** @param path - Resolved against the base URL, so `/users` keeps the origin and replaces the path. */
    goto(path: string, options?: {
        readonly signal?: AbortSignal;
    }): Promise<void>;
    locate(locator: Locator): WebElement;
    url(): string;
    /** Closes the page's context. Idempotent. */
    close(): Promise<void>;
}
````

## Referenced, not exported

```text
interface Stamp {
    /** Position in the order the log recorded events, starting at 1. */
    readonly seq: number;
    /** Direct observation of the browser, never an inference (spec §8.3). */
    readonly evidence: 'observed';
}
```
