import { describe, expect, it } from 'vitest';
import { createRequestLog, redacted } from '../../../../../src/protocols/clients/web/observation';
import type { RawRequest, RawWebEvent } from '../../../../../src/protocols/clients/web/observation';

const request = (id: string, patch: Partial<RawRequest> = {}): RawRequest => ({
  kind: 'request',
  id,
  method: 'GET',
  url: `http://app.test/api/${id}`,
  resource: 'fetch',
  headers: {},
  ...patch,
});

function recorded(events: readonly RawWebEvent[], options = {}) {
  const { log, record } = createRequestLog(options);
  for (const event of events) record(event);
  return log;
}

describe('request log', () => {
  it('records a request and its response in order, labelled as observed', () => {
    const log = recorded([
      request('a'),
      {
        kind: 'response',
        id: 'a',
        method: 'GET',
        url: 'http://app.test/api/a',
        status: 200,
        headers: {},
      },
    ]);
    expect(log.events().map(({ seq, kind, evidence }) => [seq, kind, evidence])).toEqual([
      [1, 'request', 'observed'],
      [2, 'response', 'observed'],
    ]);
  });

  it('hides the value of credential headers and keeps their names', () => {
    const log = recorded([
      request('a', {
        headers: { Authorization: 'Bearer secret', cookie: 'sid=1', accept: 'json' },
      }),
      {
        kind: 'response',
        id: 'a',
        method: 'GET',
        url: 'http://app.test/api/a',
        status: 200,
        headers: { 'Set-Cookie': 'sid=2', 'proxy-authorization': 'x' },
      },
    ]);
    const [req, res] = log.events();
    expect(req && 'headers' in req && req.headers).toEqual({
      Authorization: redacted,
      cookie: redacted,
      accept: 'json',
    });
    expect(res && 'headers' in res && res.headers).toEqual({
      'Set-Cookie': redacted,
      'proxy-authorization': redacted,
    });
  });
});

describe('request log headers and buffering', () => {
  it('retains the incomplete-header marker while redacting available credentials', () => {
    const log = recorded([
      request('pending', {
        headersComplete: false,
        headers: { authorization: 'secret', 'x-visible': 'value' },
      }),
      {
        kind: 'response',
        id: 'pending',
        method: 'GET',
        url: 'http://app.test/api/pending',
        status: 200,
        headersComplete: false,
        headers: { 'set-cookie': 'secret' },
      },
    ]);
    const event = log.events()[0];
    if (!event || event.kind !== 'request') throw new Error('Request missing');
    expect(event.headersComplete).toBe(false);
    expect(event.headers).toEqual({ authorization: redacted, 'x-visible': 'value' });
    const response = log.events()[1];
    if (!response || response.kind !== 'response') throw new Error('Response missing');
    expect(response.headersComplete).toBe(false);
    expect(response.headers['set-cookie']).toBe(redacted);
  });

  it('keeps no body unless asked, and cuts it to the limit', () => {
    const payload = new Uint8Array([1, 2, 3, 4]);
    const none = recorded([request('a', { body: payload })]).find()[0];
    expect(none?.body).toBeUndefined();
    const cut = recorded([request('a', { body: payload })], { bodies: { maxBytes: 2 } }).find()[0];
    expect(cut?.body).toEqual({ bytes: new Uint8Array([1, 2]), truncated: true });
    const whole = recorded([request('a', { body: payload })], {
      bodies: { maxBytes: 4 },
    }).find()[0];
    expect(whole?.body?.truncated).toBe(false);
  });

  it('discards the oldest events when full and counts them', () => {
    const log = recorded([request('a'), request('b'), request('c')], { capacity: 2 });
    expect(log.events().map(({ seq }) => seq)).toEqual([2, 3]);
    expect(log.dropped).toBe(1);
  });

  it('rejects limits that cannot work', () => {
    expect(() => createRequestLog({ capacity: 0 })).toThrow(RangeError);
    expect(() => createRequestLog({ bodies: { maxBytes: -1 } })).toThrow(RangeError);
  });

  describe('find', () => {
    const log = recorded([
      request('a'),
      request('b', { method: 'POST', resource: 'xhr' }),
      request('c', { url: 'http://app.test/page', resource: 'document' }),
      { kind: 'pageerror', message: 'boom' },
    ]);

    it('matches by method without regard to case, URL and resource, oldest first', () => {
      expect(log.find({ method: 'get' }).map(({ id }) => id)).toEqual(['a', 'c']);
      expect(log.find({ url: /\/api\//g }).map(({ id }) => id)).toEqual(['a', 'b']);
      expect(log.find({ url: 'http://app.test/page' }).map(({ id }) => id)).toEqual(['c']);
      expect(log.find({ resource: 'xhr' }).map(({ id }) => id)).toEqual(['b']);
    });

    it('returns only requests and is empty when nothing matches', () => {
      expect(log.find()).toHaveLength(3);
      expect(log.find({ method: 'DELETE' })).toEqual([]);
    });
  });
});
