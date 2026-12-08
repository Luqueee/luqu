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

interface Stamp {
  /** Position in the order the log recorded events, starting at 1. */
  readonly seq: number;
  /** Direct observation of the browser, never an inference (spec §8.3). */
  readonly evidence: 'observed';
}

export interface RequestEvent extends Stamp, Omit<RawRequest, 'body'> {
  readonly body?: ObservedBody;
}
export interface ResponseEvent extends Stamp, Omit<RawResponse, 'body'> {
  readonly body?: ObservedBody;
}
export interface FailedEvent extends Stamp, RawFailure {}
export interface PageErrorEvent extends Stamp, RawPageError {}

/** What the log exposes: redacted, stamped, and with bodies only if the log was asked to keep them. */
export type WebEvent = RequestEvent | ResponseEvent | FailedEvent | PageErrorEvent;
