import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { fastifySourceImporter } from '../../../../../src/sources/ts';

async function discover(
  source: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path = '/users/:id',
) {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-fastify-'));
  try {
    writeFileSync(
      join(root, 'app.mjs'),
      `import fastify from 'fastify'; const app = fastify(); ${source}`,
    );
    return await fastifySourceImporter.load({
      root,
      entry: 'app.mjs',
      operations: [{ id: 'resource', method, path }],
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const response = `response: { 200: { type: 'string' } }`;
it.each(['GET', 'PUT', 'PATCH', 'DELETE'] as const)('maps %s path parameters', async (method) => {
  const { contract } = await discover(
    `app.${method.toLowerCase()}('/users/:id', { schema: { ${response} } }, () => {});`,
    method,
  );
  expect(contract.operations[0]).toMatchObject({
    method,
    path: '/users/{id}',
    parameters: [{ name: 'id', in: 'path', required: true }],
  });
});
it('maps body and declared status', async () => {
  const { contract } = await discover(
    `app.post('/users/:id', { schema: { body: { type: 'string' }, response: { 201: { type: 'string' } } } }, () => {});`,
    'POST',
  );
  expect(contract.operations[0]).toMatchObject({
    requestBody: { required: true },
    responses: [{ status: 201 }],
  });
});
it('maps required query parameters', async () => {
  const { contract } = await discover(
    `app.get('/users/:id', { schema: { querystring: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] }, ${response} } }, () => {});`,
    'GET',
  );
  expect(contract.operations[0]?.parameters).toContainEqual(
    expect.objectContaining({ name: 'q', in: 'query', required: true }),
  );
});
