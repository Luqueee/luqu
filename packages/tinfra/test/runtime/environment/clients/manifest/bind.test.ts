import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect, it } from 'vitest';
import { bindService } from '../../../../../src/runtime/environment/clients/manifest/bind';
import type { ManifestService } from '../../../../../src/runtime/environment/clients/manifest';

it('binds path and query values and validates requests and declared statuses', async () => {
  const requests: { method: string | undefined; url: string | undefined }[] = [];
  const server = createServer((request, response) => {
    requests.push({ method: request.method, url: request.url });
    response.statusCode = request.url === '/unexpected' ? 418 : 204;
    response.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing server address');
    const responses = [{ status: 204 }];
    const operations: ManifestService['operations'] = [
      {
        id: 'get',
        method: 'GET',
        path: '/users/{id}',
        params: [{ name: 'id', schema: 'schema0' }],
        query: [{ name: 'tag', required: true, schema: 'schema1' }],
        responses,
      },
      ...(['PUT', 'PATCH'] as const).map((method) => ({
        id: method,
        method,
        path: '/users',
        body: { required: true, schema: 'schema0' },
        responses,
      })),
      { id: 'remove', method: 'DELETE', path: '/users', responses },
      { id: 'unexpected', method: 'GET', path: '/unexpected', responses },
    ];
    const api = await bindService(`http://127.0.0.1:${address.port}`, {
      definitions: {
        schema0: { type: 'string' },
        schema1: { type: 'array', items: { type: 'string' } },
      },
      operations,
    });
    if (!api?.get || !api.PUT || !api.PATCH || !api.remove || !api.unexpected)
      throw new Error('Missing client operations');
    await api.get({ path: { id: 'a/b' }, query: { tag: ['one two', 'x&y'] } });
    expect(requests[0]).toEqual({ method: 'GET', url: '/users/a%2Fb?tag=one%20two&tag=x%26y' });
    await api.PUT({ body: 'one' });
    await api.PATCH({ body: 'two' });
    await api.remove();
    expect(requests.map((request) => request.method)).toEqual(['GET', 'PUT', 'PATCH', 'DELETE']);
    await expect(api.get({ path: { id: 1 }, query: { tag: [] } })).rejects.toThrow();
    expect(requests).toHaveLength(4);
    await expect(api.unexpected()).rejects.toThrow();
  } finally {
    server.close();
    await once(server, 'close');
  }
});

it('sends the credentials of a bound service on every request', async () => {
  const seen: (string | undefined)[] = [];
  const server = createServer((request, response) => {
    seen.push(request.headers.authorization);
    response.statusCode = 204;
    response.end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing server address');
    const service: ManifestService = {
      definitions: {},
      operations: [{ id: 'ping', method: 'GET', path: '/ping', responses: [{ status: 204 }] }],
    };
    const url = `http://127.0.0.1:${address.port}`;
    await (await bindService(url, service, { type: 'bearer', token: 's3cret' })).ping?.();
    await (await bindService(url, service)).ping?.();
    expect(seen).toEqual(['Bearer s3cret', undefined]);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
