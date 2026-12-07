import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { driverShapeDiagnostics } from '../../../src/validation/project-rules/drivers';

const roots: string[] = [];
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'luqu-drivers-'));
  roots.push(root);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const registry = {
  modules: [{ path: 'packages/db/src/kv', family: 'keyvalue' as const }],
  packages: [
    { profile: 'driver', path: 'packages/db' },
    { profile: 'engine', path: 'packages/other' },
  ],
};
const p = 'packages/db';
const good: Record<string, string> = {
  ...Object.fromEntries(
    ['index', 'driver', 'dialect', 'catalog', 'isolation', 'errors'].map((n) => [
      `${p}/src/pg/${n}.ts`,
      n === 'dialect' ? "import type { Dialect } from '@luqu/runtime';\nexport const d = 1;\n" : '',
    ]),
  ),
  ...Object.fromEntries(
    ['dialect', 'catalog', 'conformance'].map((n) => [`${p}/test/pg/${n}.test.ts`, '']),
  ),
  // Only packages of the driver profile are inspected.
  'packages/other/src/free/anything.ts': '',
};
const without = (key: string) =>
  Object.fromEntries(Object.entries(good).filter(([file]) => file !== key));
const rules = (files: Record<string, string>) =>
  driverShapeDiagnostics(fixture(files), registry).map((d) => `${d.ruleId} ${d.path}`);

it('accepts a driver with the standard files, tests and a pure dialect', () => {
  expect(rules(good)).toEqual([]);
});

it('rejects a missing file and an invented file name', () => {
  expect(rules({ ...without(`${p}/src/pg/errors.ts`), [`${p}/src/pg/helpers.ts`]: '' })).toEqual([
    `DRIVER-001 ${p}/src/pg`,
    `DRIVER-001 ${p}/src/pg/helpers.ts`,
  ]);
});

it('rejects a driver without its conformance test', () => {
  expect(rules(without(`${p}/test/pg/conformance.test.ts`))).toEqual([
    `DRIVER-002 ${p}/test/pg/conformance.test.ts`,
  ]);
});

it('requires a loader test only when the driver has a loader', () => {
  expect(rules({ ...good, [`${p}/src/pg/loader.ts`]: '' })).toEqual([
    `DRIVER-002 ${p}/test/pg/loader.test.ts`,
  ]);
});

it('rejects a dialect that imports a value', () => {
  expect(
    rules({ ...good, [`${p}/src/pg/dialect.ts`]: "import { readFileSync } from 'node:fs';\n" }),
  ).toEqual([`DRIVER-003 ${p}/src/pg/dialect.ts`]);
});

const kv = (name: string) => `${p}/src/kv/${name}.ts`;
const keyvalue: Record<string, string> = {
  ...Object.fromEntries(['index', 'driver', 'errors'].map((n) => [kv(n), ''])),
  [`${p}/test/kv/conformance.test.ts`]: '',
};

it('holds a driver of a declared key-value family to its own shape, with no dialect or catalog', () => {
  expect(rules(keyvalue)).toEqual([]);
  expect(rules({ ...keyvalue, [kv('dialect')]: '' })).toEqual([
    `DRIVER-001 ${p}/src/kv/dialect.ts`,
  ]);
});

it('still requires the conformance test of a key-value driver', () => {
  const { [`${p}/test/kv/conformance.test.ts`]: _, ...rest } = keyvalue;
  expect(rules(rest)).toEqual([`DRIVER-002 ${p}/test/kv/conformance.test.ts`]);
});
