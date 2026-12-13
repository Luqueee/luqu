import { expect, it } from 'vitest';
import { portableContract } from '../../../../src/sources/go/helper/portable';
import { decodeReport } from '../../../../src/sources/go/helper/report';
import { validateReport } from '../../../../src/sources/go/helper/validate';

it('preserves a route header and its module-relative evidence', () => {
  const route = 'internal/routes/router.go';
  const middleware = 'internal/middleware/auth.go';
  const report = decodeReport({
    version: 3,
    sources: [route, middleware].map((path) => ({ path, sha256: 'a'.repeat(64) })),
    operations: [
      {
        id: 'run',
        method: 'POST',
        path: '/run',
        route: { file: route, offset: 10 },
        body: { at: { file: route, offset: 20 }, schema: { type: 'object' } },
        headers: [{ name: 'Authorization', required: false, at: { file: middleware, offset: 30 } }],
        responses: [{ status: 200, at: { file: route, offset: 40 }, schema: { type: 'object' } }],
      },
    ],
  });
  validateReport(report, { root: '/module/cmd/server', operations: [{ id: 'run', path: '/run' }] });
  const contract = portableContract(report, 'fiber', (error) => error);
  const parameter = contract.operations[0]?.parameters[0];
  expect(parameter).toMatchObject({ name: 'Authorization', in: 'header', required: false });
  expect(contract.operations[0]?.source).toBe(`root0/${route}`);
  expect(contract.schemas.find((schema) => schema.id === parameter?.schema)).toMatchObject({
    source: `root0/${middleware}`,
    pointer: '/fiber/30/header/run/Authorization',
    schema: { type: 'string' },
  });
});

it('maps path and query parameters and method-specific bodies', () => {
  const at = { file: 'main.go', offset: 1 };
  const responses = [{ status: 200, at, schema: { type: 'string' } }];
  const operations = (['GET', 'PUT', 'PATCH', 'DELETE'] as const).map((method) => ({
    id: method.toLowerCase(),
    method,
    path: '/users/:id',
    route: at,
    params: [{ name: 'id', at }],
    query: [{ name: 'limit', at, required: false }],
    ...(method === 'PUT' || method === 'PATCH' ? { body: { at, schema: { type: 'object' } } } : {}),
    responses,
  }));
  const report = decodeReport({
    version: 3,
    sources: [{ path: 'main.go', sha256: 'a'.repeat(64) }],
    operations,
  });
  validateReport(report, { root: '/module', operations });
  const contract = portableContract(report, 'fiber', (error) => error);
  for (const operation of contract.operations) {
    expect(operation.path).toBe('/users/{id}');
    expect(operation.parameters).toMatchObject([
      { name: 'id', in: 'path', required: true },
      { name: 'limit', in: 'query', required: false },
    ]);
    expect(operation.requestBody !== undefined).toBe(
      operation.method === 'PUT' || operation.method === 'PATCH',
    );
    for (const parameter of operation.parameters) {
      expect(contract.schemas.find((schema) => schema.id === parameter.schema)?.schema).toEqual({
        type: 'string',
      });
    }
  }
});

it('rejects invalid report versions, bodies, parameters, and methods', () => {
  const at = { file: 'main.go', offset: 0 };
  const operation = {
    id: 'read',
    method: 'GET',
    path: '/:id',
    route: at,
    params: [{ name: 'id', at }],
    responses: [{ status: 200, at, schema: { type: 'string' } }],
  };
  const base = {
    version: 3,
    sources: [{ path: 'main.go', sha256: 'a'.repeat(64) }],
    operations: [operation],
  };
  const input = {
    root: '/module',
    operations: [{ id: 'read', method: 'GET' as const, path: '/:id' }],
  };
  expect(() => decodeReport({ ...base, version: 1 })).toThrow();
  expect(() => decodeReport({ ...base, version: 2 })).toThrow();
  expect(() => decodeReport({ ...base, operations: [{ ...operation, method: 'HEAD' }] })).toThrow();
  for (const changed of [
    { ...operation, body: { at, schema: {} } },
    { ...operation, responses: [...operation.responses, { status: 100, at, schema: {} }] },
    { ...operation, params: [{ name: 'other', at }] },
    {
      ...operation,
      query: [
        { name: 'x', at, required: false },
        { name: 'x', at, required: true },
      ],
    },
    { ...operation, method: 'DELETE' },
  ])
    expect(() => validateReport(decodeReport({ ...base, operations: [changed] }), input)).toThrow();
});
