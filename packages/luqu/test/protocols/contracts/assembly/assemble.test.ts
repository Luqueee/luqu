import { expect, it } from 'vitest';
import {
  assembleHttpContract,
  ContractAssemblyError,
} from '../../../../src/protocols/contracts/assembly';
import type { DiscoveredOperation } from '../../../../src/protocols/contracts/assembly';

const schema = (pointer: string) => ({ file: 'a.ts', pointer, schema: { type: 'string' } });
const idParameter = { ...schema('/id'), name: 'id', in: 'path' as const, required: true };
const get: DiscoveredOperation = {
  id: 'get',
  method: 'GET',
  path: '/users/{id}',
  file: 'a.ts',
  pointer: '/route',
  parameters: [idParameter, { ...schema('/q'), name: 'q', in: 'query', required: false }],
  responses: [{ ...schema('/ok'), status: 200 }],
};
const post: DiscoveredOperation = {
  id: 'post',
  method: 'POST',
  path: '/',
  file: 'a.ts',
  pointer: '/post',
  parameters: [],
  body: schema('/body'),
  responses: [{ ...schema('/created'), status: 201 }],
};
const del: DiscoveredOperation = {
  id: 'del',
  method: 'DELETE',
  path: '/',
  file: 'a.ts',
  pointer: '/delete',
  parameters: [],
  responses: [{ ...schema('/deleted'), status: 204 }],
};
const assemble = (operations: readonly DiscoveredOperation[]) =>
  assembleHttpContract({
    sources: [
      { file: 'z.ts', sha256: 'z' },
      { file: 'a.ts', sha256: 'a' },
    ],
    operations,
  });

it('assembles sorted sources and ordered schema references', () => {
  const contract = assemble([get, post, del]);
  expect(contract.sources.map((s) => s.id)).toEqual(['root0/a.ts', 'root0/z.ts']);
  expect(contract.schemas.map((s) => s.id)).toEqual(
    ['/id', '/q', '/ok', '/body', '/created', '/deleted'].map((p) => `root0/a.ts#${p}`),
  );
  expect(contract.operations[0]?.parameters[0]?.schema).toBe('root0/a.ts#/id');
  expect(contract.operations[1]?.requestBody).toEqual({
    required: true,
    schema: 'root0/a.ts#/body',
  });
  expect(contract.operations[2]?.source).toBe('root0/a.ts');
});
it('rejects every assembly invariant', () => {
  const invalid: DiscoveredOperation[][] = [
    [get, get],
    [{ ...get, parameters: [] }],
    [{ ...get, parameters: [{ ...idParameter, required: false }] }],
    [{ ...get, parameters: [idParameter, idParameter] }],
    [{ ...get, body: schema('/body') }],
    [{ ...get, responses: [] }],
    [{ ...get, responses: [{ ...schema('/x'), status: 199 }] }],
    [{ ...get, responses: [{ ...schema('/x'), status: 200.5 }] }],
    [{ ...get, responses: [{ ...schema('/x'), status: 600 }] }],
    [{ ...get, responses: [{ ...schema('/x'), status: 500 }] }],
    [
      {
        ...get,
        responses: [
          { ...schema('/x'), status: 200 },
          { ...schema('/y'), status: 200 },
        ],
      },
    ],
    [{ ...get, responses: [{ ...schema('/id'), status: 200 }] }],
  ];
  for (const operations of invalid)
    expect(() => assemble(operations)).toThrow(ContractAssemblyError);
});
