import { expect, it } from 'vitest';
import { mergeContracts } from '../../../../src/protocols/contracts/http';
import type { PortableHttpContract } from '../../../../src/protocols/contracts/http';

const contract = (
  document: string,
  operations: readonly string[],
  schemas: PortableHttpContract['schemas'] = [],
  hash = 'a'.repeat(64),
): PortableHttpContract => ({
  version: 1,
  protocol: 'http',
  sources: [{ id: document, sha256: hash }],
  schemas,
  operations: operations.map((id) => ({
    id,
    method: 'GET',
    path: `/${id}`,
    parameters: [],
    responses: [{ status: 200 }],
    source: document,
    pointer: `/paths/${id}`,
  })),
});
const common = (text = 'string') => ({
  id: 'root0/common.yaml#/Id',
  source: 'root0/common.yaml',
  pointer: '/Id',
  schema: { type: text },
});

it('joins operations in order and counts a shared source or schema once', () => {
  const left = { ...contract('root0/a.yaml', ['one', 'two'], [common()]) };
  const right = {
    ...contract('root0/b.yaml', ['three'], [common()]),
    sources: [...contract('root0/b.yaml', []).sources, ...left.sources],
  };
  const merged = mergeContracts([left, right]);
  expect(merged.operations.map((item) => item.id)).toEqual(['one', 'two', 'three']);
  expect(merged.schemas).toHaveLength(1);
  expect(merged.sources.map((item) => item.id)).toEqual(['root0/a.yaml', 'root0/b.yaml']);
});

it('names both documents when an operation id repeats', () => {
  expect(() =>
    mergeContracts([contract('root0/a.yaml', ['list']), contract('root0/b.yaml', ['list'])]),
  ).toThrow('Operation list is defined in root0/a.yaml and in root0/b.yaml');
});

it('refuses an id that carries different content', () => {
  expect(() =>
    mergeContracts([
      contract('root0/a.yaml', ['one'], [common('string')]),
      contract('root0/b.yaml', ['two'], [common('integer')]),
    ]),
  ).toThrow('Schema root0/common.yaml#/Id has two different definitions');
  expect(() =>
    mergeContracts([
      contract('root0/a.yaml', ['one']),
      contract('root0/a.yaml', ['two'], [], 'b'.repeat(64)),
    ]),
  ).toThrow('Document root0/a.yaml has two different contents');
  expect(() => mergeContracts([])).toThrow('Nothing to merge');
});
