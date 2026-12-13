import type { HttpContract } from '../../../contracts/http';
import { createCall, createRaw, createResult } from './operations';
import { createRequestSender } from './send';
import type { HttpClient, HttpClientOptions, HttpRequestOptions } from './types';
export type {
  HttpClient,
  HttpClientOptions,
  HttpCredentials,
  HttpRequestOptions,
  HttpOperationResult,
  HttpRawResult,
} from './types';

function createTransport<TContract extends HttpContract>(
  options: HttpClientOptions<TContract>,
  baseUrl: URL,
  fetcher: typeof globalThis.fetch,
) {
  return (path: string, init: RequestInit): Promise<Response> => {
    const url = new URL(path.replace(/^\//, ''), baseUrl);
    if (url.origin !== baseUrl.origin || url.username || url.password)
      throw new TypeError('HTTP operation URL must remain on the configured origin');
    const credentials = options.credentials;
    if (credentials === undefined) return fetcher(url, init);
    const headers = new Headers(init.headers);
    if (credentials.type === 'bearer') {
      if (headers.has('authorization')) throw new TypeError('Authorization header already set');
      headers.set('authorization', `Bearer ${credentials.token}`);
    } else {
      if (headers.has(credentials.name)) throw new TypeError('Credential header already set');
      headers.set(credentials.name, credentials.value);
    }
    return fetcher(url, { ...init, headers, redirect: 'error' });
  };
}

export function createHttpClient<const TContract extends HttpContract = Record<string, never>>(
  options: HttpClientOptions<TContract>,
): HttpClient<TContract> {
  if (options.credentials?.type === 'api-key' && options.credentials.in !== 'header')
    throw new TypeError('Only header API key credentials are supported');
  const baseUrl = new URL(options.baseUrl);
  if (!baseUrl.pathname.endsWith('/')) baseUrl.pathname += '/';
  const fetcher = options.fetch ?? globalThis.fetch;

  const transport = createTransport(options, baseUrl, fetcher);
  const get = (path: string, requestOptions?: HttpRequestOptions): Promise<Response> =>
    transport(path, { method: 'GET', signal: requestOptions?.signal ?? null });

  const send = createRequestSender(options.contract, transport);
  const call = createCall<TContract>(send);
  const result = createResult<TContract>(send);
  const raw = createRaw(send);
  return { get, call, result, raw };
}
