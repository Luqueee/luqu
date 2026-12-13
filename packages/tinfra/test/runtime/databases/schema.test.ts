import { expect, it } from 'vitest';
import { isRow } from '../../../src/runtime/databases';

const table = {
  columns: {
    id: { type: 'number', nullable: false },
    bio: { type: 'string', nullable: true },
    at: { type: 'date', nullable: false },
    blob: { type: 'bytes', nullable: false },
    data: { type: 'json', nullable: false },
  },
  primaryKey: ['id'],
} as const;
const row = { id: 1, bio: null, at: new Date(0), blob: new Uint8Array(), data: { a: 1 } };

it('accepts a row of the declared shape, nulls only where nullable', () => {
  expect(isRow(table, row)).toBe(true);
  expect(isRow(table, { ...row, bio: 'x' })).toBe(true);
});

it('rejects a row from a stale schema: missing column, wrong type, unexpected null', () => {
  const { bio: _bio, ...missing } = row;
  expect(isRow(table, missing)).toBe(false);
  expect(isRow(table, { ...row, id: '1' })).toBe(false);
  expect(isRow(table, { ...row, id: null })).toBe(false);
  expect(isRow(table, { ...row, at: '2020-01-01' })).toBe(false);
  expect(isRow(table, null)).toBe(false);
});
