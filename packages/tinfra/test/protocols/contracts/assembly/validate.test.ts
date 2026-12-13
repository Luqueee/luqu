import { expect, it } from 'vitest';
import {
  ContractAssemblyError,
  validateHttpOperations,
} from '../../../../src/protocols/contracts/assembly';
import type { PortableHttpOperation } from '../../../../src/protocols/contracts/http';

const operation = (overrides: Partial<PortableHttpOperation> = {}): PortableHttpOperation => ({
  id: 'a',
  method: 'GET',
  path: '/',
  parameters: [],
  responses: [{ status: 200 }],
  source: 'root0/a.ts',
  pointer: '/a',
  ...overrides,
});
const parameter = (name: string, location: 'path' | 'query' | 'header', required = true) => ({
  name,
  in: location,
  required,
  schema: 'root0/a.ts#/s',
});
const body = { required: true, schema: 'root0/a.ts#/b' };

it('accepts path parameters declared in any order', () => {
  expect(() =>
    validateHttpOperations([
      operation({ path: '/{a}/{b}', parameters: [parameter('b', 'path'), parameter('a', 'path')] }),
    ]),
  ).not.toThrow();
});

it.each([
  ['duplicate operation ids', [operation(), operation()]],
  [
    'header names differing only by case',
    [operation({ parameters: [parameter('X', 'header'), parameter('x', 'header')] })],
  ],
  [
    'a path parameter that is not required',
    [operation({ path: '/{a}', parameters: [parameter('a', 'path', false)] })],
  ],
  [
    'a repeated placeholder',
    [operation({ path: '/{a}/{a}', parameters: [parameter('a', 'path')] })],
  ],
  ['a path parameter without placeholder', [operation({ parameters: [parameter('a', 'path')] })]],
  [
    'a parameter name outside the allowed characters',
    [operation({ parameters: [parameter('a.b', 'query', false)] })],
  ],
  [
    'serialization outside query parameters',
    [operation({ parameters: [{ ...parameter('a', 'header'), style: 'form' as const }] })],
  ],
  ['a path with a query string', [operation({ path: '/a?b=1' })]],
  ['a GET request body', [operation({ requestBody: body })]],
  ['no success response', [operation({ responses: [{ status: 404 }] })]],
])('rejects %s', (_name, operations) => {
  expect(() => validateHttpOperations(operations, { strict: false })).toThrow(
    ContractAssemblyError,
  );
});

it('names the offending operation', () => {
  expect(() => validateHttpOperations([operation({ id: 'broken', path: 'x' })])).toThrow(
    expect.objectContaining({ operation: 'broken', message: 'Unsupported path: broken' }),
  );
});

it('keeps 1xx statuses and DELETE bodies out unless the rules are lenient', () => {
  const informational = operation({ responses: [{ status: 100 }, { status: 200 }] });
  const deleteBody = operation({ method: 'DELETE', requestBody: body });
  for (const candidate of [informational, deleteBody]) {
    expect(() => validateHttpOperations([candidate])).toThrow(ContractAssemblyError);
    expect(() => validateHttpOperations([candidate], { strict: false })).not.toThrow();
  }
});
