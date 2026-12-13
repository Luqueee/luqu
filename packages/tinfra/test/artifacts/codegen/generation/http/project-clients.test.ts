import { expect, it } from 'vitest';
import type { PortableHttpContract, PortableHttpOperation } from 'tinfra';
import { generateServiceContract } from '../../../../../src/artifacts/generation/http/project-clients';
import { decodeContract } from '../../../../../src/artifacts/generation/http/portable';

const source = 'root0/api.go';
const schema = `${source}#/string`;
const header = (name: string, required: boolean) => ({
  name,
  required,
  in: 'header' as const,
  schema,
});
const operation = (
  id: string,
  parameters: PortableHttpOperation['parameters'],
  required?: boolean,
): PortableHttpOperation => ({
  id,
  method: 'POST',
  path: '/run',
  parameters,
  responses: [{ status: 200, schema }],
  source,
  pointer: `/${id}`,
  ...(required !== undefined && { requestBody: { required, schema } }),
});
const contract = (operations: readonly PortableHttpOperation[]): PortableHttpContract => ({
  version: 1,
  protocol: 'http',
  sources: [{ id: source, sha256: 'a'.repeat(64) }],
  schemas: [{ id: schema, source, pointer: '/string', schema: { type: 'string' } }],
  operations,
});

it('generates header aliases and preserves required and optional inputs', async () => {
  const generated = await generateServiceContract(
    'api',
    contract([
      operation('bodyAndOptionalHeader', [header('X-Token', false)], true),
      operation('optionalOnly', [header('X-Optional', false)]),
      operation('requiredHeader', [header('X-Token', true)], false),
      operation('withoutInput', []),
    ]),
  );
  const manifest: unknown = JSON.parse(
    generated.split('generated<Client>(')[1]?.slice(0, -3) ?? '',
  );
  expect(manifest).toMatchObject({
    operations: [
      { headers: [{ name: 'X-Token', required: false, schema: 'schema0' }] },
      { headers: [{ name: 'X-Optional', required: false, schema: 'schema0' }] },
      { headers: [{ name: 'X-Token', required: true, schema: 'schema0' }] },
      { id: 'withoutInput' },
    ],
  });
  expect(manifest).not.toHaveProperty('operations.3.headers');
  expect(generated).toContain(
    `"bodyAndOptionalHeader": (input: { body: TinfraService0Operation0.GeneratedTypes['body']; headers?: TinfraService0Operation0.GeneratedTypes['headers'] }`,
  );
  expect(generated).toContain(
    `"optionalOnly": (input?: { headers?: TinfraService0Operation1.GeneratedTypes['headers'] }`,
  );
  expect(generated).toContain(
    `"requiredHeader": (input: { body?: TinfraService0Operation2.GeneratedTypes['body']; headers: TinfraService0Operation2.GeneratedTypes['headers'] }`,
  );
  expect(generated).toContain('"withoutInput": (input?: undefined');
  expect(generated).toMatch(/"X-Token": \w+\s*\n/);
  expect(generated).toMatch(/"X-Optional"\?: \w+\s*\n/);
});

it('generates path and query manifest entries and input types', async () => {
  const generated = await generateServiceContract(
    'api',
    contract([
      {
        ...operation('query', [
          { name: 'id', in: 'path', required: true, schema },
          { name: 'q', in: 'query', required: false, schema, style: 'form', explode: true },
        ]),
        method: 'GET',
        path: '/users/{id}',
      },
    ]),
  );
  expect(JSON.parse(generated.split('generated<Client>(')[1]?.slice(0, -3) ?? '')).toMatchObject({
    operations: [
      {
        method: 'GET',
        params: [{ name: 'id', schema: 'schema0' }],
        query: [{ name: 'q', required: false, schema: 'schema0' }],
      },
    ],
  });
  expect(generated).toContain(
    `"query": (input: { path: TinfraService0Operation0.GeneratedTypes['path']; query?: TinfraService0Operation0.GeneratedTypes['query'] }`,
  );
});

it('rejects invalid project operations with the operation id', async () => {
  const base = operation('invalid', []);
  for (const invalid of [
    { ...base, method: 'DELETE' as const, requestBody: { required: true, schema } },
    { ...base, path: '/users/{id}' },
    { ...base, path: '/users/../x' },
    { ...base, path: '/users//x' },
    {
      ...base,
      path: '/users/{id}/{id}',
      parameters: [{ name: 'id', in: 'path' as const, required: true, schema }],
    },
    { ...base, method: 'GET' as const, requestBody: { required: true, schema } },
    { ...base, parameters: [header('X', true), header('x', false)] },
  ]) {
    await expect(generateServiceContract('api', contract([invalid]))).rejects.toThrow('api');
  }
  expect(() =>
    decodeContract(
      {
        ...contract([base]),
        operations: [
          {
            ...base,
            parameters: [{ name: 'q', in: 'query', required: false, schema, style: 'deepObject' }],
          },
        ],
      },
      true,
    ),
  ).toThrow('invalid');
  expect(() =>
    decodeContract(
      {
        ...contract([base]),
        operations: [
          { ...base, parameters: [{ name: 'session', in: 'cookie', required: false, schema }] },
        ],
      },
      true,
    ),
  ).toThrow('invalid');
});

it('generates a deterministic service contract with shared schemas and declared errors', async () => {
  const get: PortableHttpOperation = {
    ...operation('getUser', [{ name: 'id', in: 'path', required: true, schema }]),
    method: 'GET',
    path: '/users/{id}',
    responses: [
      { status: 404, schema },
      { status: 200, schema },
    ],
  };
  const post: PortableHttpOperation = {
    ...operation('createUser', [], true),
    path: '/users',
    responses: [
      { status: 400, schema },
      { status: 201, schema },
    ],
  };
  const input = contract([get, post]);
  const text = await generateServiceContract('api', input);
  expect(text).toBe(await generateServiceContract('api', contract([post, get])));
  expect(text).toContain('// Generated by tinfra for "api"; do not edit.');
  expect(text).toContain("import { generated } from 'tinfra';");
  expect(text).toContain("path: TinfraService0Operation1.GeneratedTypes['path']");
  expect(text).toContain("body: TinfraService0Operation0.GeneratedTypes['body']");
  expect(text).toContain('status: 404; ok: false');
  expect(text).toContain('status: 400; ok: false');
  expect(text.endsWith('\n')).toBe(true);
});

it('names the binding when a contract is unsupported', async () => {
  const invalid: PortableHttpOperation = {
    ...operation('bad', []),
    method: 'GET',
    requestBody: { required: true, schema },
  };
  await expect(generateServiceContract('broken-api', contract([invalid]))).rejects.toThrow(
    'broken-api',
  );
});
