import { describe, expect, it } from 'vitest';
import {
  RedirectHops,
  responseStatus,
} from '../../../../../src/protocols/clients/web-engines/puppeteer/event';
import type { RawWebEvent } from '../../../../../src/protocols/clients/web/observation';

type Raw = Parameters<RedirectHops['observe']>[0];

const base = 'http://127.0.0.1:1';
const bidiHeaders = (record: Record<string, string>) =>
  Object.entries(record).map(([name, value]) => ({ name, value: { value } }));

function raw(path: string, redirectCount: number, status: number, location?: string): Raw {
  return {
    redirectCount,
    request: {
      request: 'chrome-1',
      url: base + path,
      method: 'GET',
      headers: bidiHeaders({ accept: '*/*' }),
      'goog:resourceType': 'Fetch',
    },
    response: {
      status,
      statusText: location ? 'Found' : 'OK',
      headers: bidiHeaders(location ? { location } : { 'content-type': 'text/plain' }),
    },
  };
}

function hops() {
  const events: RawWebEvent[] = [];
  let serial = 1;
  const redirects = new RedirectHops(
    (event) => events.push(event),
    () => String(++serial),
  );
  return { events, redirects };
}

describe('Puppeteer redirect hops', () => {
  it('rebuilds the request and response of a hop whose beforeRequestSent Chrome never sent', () => {
    const { events, redirects } = hops();
    redirects.requested('chrome-1', 0); // Puppeteer reported /api/redirect (id "1") itself
    redirects.observe(raw('/api/redirect', 0, 302, '/api/redirected'));
    redirects.observe(raw('/api/redirected', 1, 200));
    redirects.observe(raw('/api/redirected', 1, 200));

    expect(events).toMatchObject([
      {
        kind: 'request',
        id: '2',
        method: 'GET',
        url: `${base}/api/redirected`,
        resource: 'fetch',
        headers: { accept: '*/*' },
      },
      { kind: 'response', id: '2', url: `${base}/api/redirected`, status: 200 },
    ]);
  });

  it('leaves a hop Puppeteer reported itself, and requests of other contexts, alone', () => {
    const { events, redirects } = hops();
    redirects.observe(raw('/api/redirected', 1, 200));
    redirects.requested('chrome-1', 0);
    redirects.requested('chrome-1', 1);
    redirects.observe(raw('/api/redirected', 1, 200));
    expect(events).toEqual([]);
  });

  it('reports the redirect status Chrome replaced with the next hop status', () => {
    expect(responseStatus(200, 'Found', '/next')).toBe(302);
    expect(responseStatus(200, 'Found', undefined)).toBe(200);
    expect(responseStatus(201, 'Created', '/items/1')).toBe(201);
    expect(responseStatus(307, 'Temporary Redirect', '/next')).toBe(307);
  });
});
