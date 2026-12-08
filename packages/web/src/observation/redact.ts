import type { Headers } from './model';

/** What replaces the value of a header that carries credentials. */
export const redacted = '[redacted]';

const sensitive = new Set(['authorization', 'cookie', 'set-cookie', 'proxy-authorization']);

/** Keeps every header name and hides the values of those that carry credentials. */
export function redactHeaders(headers: Headers): Headers {
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      sensitive.has(name.toLowerCase()) ? redacted : value,
    ]),
  );
}
