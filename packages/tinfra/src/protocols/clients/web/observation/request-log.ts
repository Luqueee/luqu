import type {
  ObservedBody,
  RawRequest,
  RawResponse,
  RawWebEvent,
  RequestEvent,
  ResourceKind,
  ResponseEvent,
  WebEvent,
} from './model';
import { redactHeaders } from './redaction';

/** What a request log keeps. */
export interface ObserveOptions {
  /** Most events kept; the oldest are discarded and counted in `dropped`. Defaults to 1000. */
  readonly capacity?: number;
  /** Keep bodies, cut to this many bytes. Bodies are not kept unless this is set. */
  readonly bodies?: { readonly maxBytes: number };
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

function body(raw: Uint8Array | undefined, limit: number | undefined): ObservedBody | undefined {
  if (raw === undefined || limit === undefined) return undefined;
  const truncated = raw.byteLength > limit;
  return { bytes: truncated ? raw.subarray(0, limit) : raw, truncated };
}

function request(raw: RawRequest, seq: number, limit: number | undefined): RequestEvent {
  const { body: payload, ...rest } = raw;
  const kept = body(payload, limit);
  return {
    ...rest,
    seq,
    evidence: 'observed',
    headers: redactHeaders(raw.headers),
    ...(kept ? { body: kept } : {}),
  };
}

function response(raw: RawResponse, seq: number, limit: number | undefined): ResponseEvent {
  const { body: payload, ...rest } = raw;
  const kept = body(payload, limit);
  return {
    ...rest,
    seq,
    evidence: 'observed',
    headers: redactHeaders(raw.headers),
    ...(kept ? { body: kept } : {}),
  };
}

function stamp(raw: RawWebEvent, seq: number, limit: number | undefined): WebEvent {
  switch (raw.kind) {
    case 'request':
      return request(raw, seq, limit);
    case 'response':
      return response(raw, seq, limit);
    default:
      return { ...raw, seq, evidence: 'observed' };
  }
}

function matches(event: RequestEvent, match: RequestMatch): boolean {
  const { method, url, resource } = match;
  if (method !== undefined && event.method.toUpperCase() !== method.toUpperCase()) return false;
  if (resource !== undefined && event.resource !== resource) return false;
  if (typeof url === 'string') return event.url === url;
  if (url === undefined) return true;
  url.lastIndex = 0; // a global or sticky pattern would otherwise skip matches
  return url.test(event.url);
}

/**
 * A bounded log and the function that feeds it.
 *
 * @param options - Capacity and whether to keep bodies.
 * @returns The `log` to read and `record` to give it what a driver emits.
 * @throws RangeError If `capacity` is not a positive integer or `bodies.maxBytes` is not a non-negative integer.
 */
export function createRequestLog(options: ObserveOptions = {}): {
  readonly log: RequestLog;
  readonly record: (event: RawWebEvent) => void;
} {
  const capacity = options.capacity ?? 1000;
  const limit = options.bodies?.maxBytes;
  if (!Number.isInteger(capacity) || capacity < 1)
    throw new RangeError('capacity must be a positive integer');
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 0))
    throw new RangeError('bodies.maxBytes must be a non-negative integer');
  const kept: WebEvent[] = [];
  let seq = 0;
  let dropped = 0;
  const log: RequestLog = {
    get dropped() {
      return dropped;
    },
    events: () => [...kept],
    find: (match = {}) =>
      kept.filter(
        (event): event is RequestEvent => event.kind === 'request' && matches(event, match),
      ),
  };
  return {
    log,
    record: (event) => {
      seq += 1;
      kept.push(stamp(event, seq, limit));
      if (kept.length > capacity) {
        kept.shift();
        dropped += 1;
      }
    },
  };
}
