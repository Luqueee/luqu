import { createServer } from 'node:http';
import { once } from 'node:events';
import { external } from '@luqu/runtime';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { generated, luqu } from '../../../src';
import type { ServiceSource } from '../../../src/config';

interface Client {
  get(input: { path: { id: unknown }; query: { tag: unknown } }): Promise<unknown>;
  post(input: { body: unknown }): Promise<unknown>;
  unexpected(): Promise<unknown>;
}

const contract = generated<Client>({
  definitions: { schema0: { type: 'string' } },
  operations: [
    {
      id: 'get',
      method: 'GET',
      path: '/users/{id}',
      params: [{ name: 'id', schema: 'schema0' }],
      query: [{ name: 'tag', required: true, schema: 'schema0' }],
      responses: [{ status: 204 }, { status: 404 }],
    },
    {
      id: 'post',
      method: 'POST',
      path: '/users',
      body: { required: true, schema: 'schema0' },
      responses: [{ status: 204 }],
    },
    { id: 'unexpected', method: 'GET', path: '/unexpected', responses: [{ status: 204 }] },
  ],
});
const requests: string[] = [];
const server = createServer((request, response) => {
  requests.push(`${request.method} ${request.url}`);
  response.statusCode = request.url?.startsWith('/users/missing')
    ? 404
    : request.url === '/unexpected'
      ? 418
      : 204;
  response.end();
});
let url = '';
beforeAll(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing address');
  url = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  server.close();
  await once(server, 'close');
});

it('rejects unexpected manifest properties', () => {
  const invalid = { definitions: {}, operations: [], unexpected: true };
  expect(() => generated<unknown>(invalid)).toThrow();
});
it('binds a generated client and validates requests and statuses', async () => {
  const source: ServiceSource = {
    kind: 'express',
    root: '.',
    entry: 'app.ts',
    operation: { id: 'get', path: '/users/:id' },
  };
  const project = luqu.bind('api', external({ url: 'http://127.0.0.1:1' }), {
    contract,
    source,
    timeoutMs: 1000,
  });
  const child = project.with({ api: external({ url }) });
  expect(project.sources()).toEqual({ api: { source } });
  expect(child.sources()).toEqual({ api: { source } });
  await using env = await child.start(['api']);
  await env.api.client.get({ path: { id: 'a/b' }, query: { tag: 'x y' } });
  expect(requests[0]).toBe('GET /users/a%2Fb?tag=x%20y');
  expect(await env.api.client.get({ path: { id: 'missing' }, query: { tag: 'x' } })).toMatchObject({
    status: 404,
  });
  await env.api.client.post({ body: 'ok' });
  await expect(env.api.client.get({ path: { id: 1 }, query: { tag: 'x' } })).rejects.toThrow();
  await expect(env.api.client.get({ path: { id: 'x' }, query: { tag: 1 } })).rejects.toThrow();
  await expect(env.api.client.post({ body: 1 })).rejects.toThrow();
  await expect(env.api.client.unexpected()).rejects.toThrow();
});
