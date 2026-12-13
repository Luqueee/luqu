import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { testPolicyDiagnostics } from '../../src/validation/dependencies/test-policy';
import type { Registry } from '../../src/validation/registry/model';

const roots: string[] = [];
const limits = {
  maxFilesPerDirectory: 8,
  maxSubdirectories: 6,
  maxEntriesPerDirectory: 10,
  maxFeatureDepth: 4,
};
const registry: Registry = {
  version: 1,
  packages: [
    {
      name: '@example/a',
      path: 'packages/a',
      dependencies: [],
      entryPoints: ['packages/a/src/index.ts'],
      modules: [],
    },
    {
      name: '@example/b',
      path: 'packages/b',
      dependencies: [],
      entryPoints: ['packages/b/src/index.ts'],
      modules: [],
    },
  ],
  modules: [],
  externalDependencies: [],
  toolingRoots: ['tooling/check/src'],
};
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tinfra-test-policy-'));
  roots.push(root);
  for (const [file, contents] of Object.entries(files)) {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, contents);
  }
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('rejects focused and conditional test selection but permits ordinary tests', () => {
  const root = fixture({
    'packages/a/test/example.test.ts':
      "it('runs', () => {});\nit.only('focused', () => {});\ndescribe.skipIf(true)('skipped', () => {});",
  });
  const diagnostics = testPolicyDiagnostics(root, registry, limits).filter(
    (item) => item.ruleId === 'POLICY-002',
  );
  expect(diagnostics).toEqual([
    expect.objectContaining({ actual: 'it.only', line: 2 }),
    expect.objectContaining({ actual: 'describe.skipIf', line: 3 }),
  ]);
});

it('detects chained, aliased and literal-computed runner selection without unrelated matches', () => {
  const root = fixture({
    'packages/a/test/example.test.ts': [
      "import { it as check, describe as group, fit as focus } from 'vitest';",
      "import * as runner from 'vitest';",
      "import { test as unrelated } from 'other';",
      'const alias = check;',
      "check.each([[1]]).only('focused', () => {});",
      "alias['skip']('skipped', () => {});",
      "runner['test'].concurrent['runIf'](true)('conditional', () => {});",
      "group.skipIf(true).each([[1]])('conditional', () => {});",
      'const object = { it: { only() {} } }; object.it.only();',
      'unrelated.only();',
      'function local(test: { only(): void }) { test.only(); }',
      "check.each([[1]])('ordinary', () => {});",
      "focus('focused', () => {});",
      "xit('skipped', () => {});",
      "const later = focus; later('focused', () => {});",
      "runner['fit']('focused', () => {});",
    ].join('\n'),
  });
  const diagnostics = testPolicyDiagnostics(root, registry, limits).filter(
    (item) => item.ruleId === 'POLICY-002',
  );
  expect(diagnostics.map((item) => item.line)).toEqual([5, 6, 7, 8, 13, 14, 15, 16]);
});

it('detects selection through local and cross-file runner aliases without flagging unrelated aliases', () => {
  const root = fixture({
    'packages/a/test/runners.ts': [
      "export { it as check, fit as focus } from 'vitest';",
      "export * as runner from 'vitest';",
      "export { it as unrelated } from 'other';",
    ].join('\n'),
    'packages/a/test/barrel.ts': [
      "export { check as verify, focus as focused, runner, unrelated } from './runners';",
    ].join('\n'),
    'packages/a/test/example.test.ts': [
      "import { verify, focused, runner, unrelated } from './barrel';",
      "import * as api from './barrel';",
      'const alias = verify;',
      'const namespace = runner;',
      'const { only: exclusive } = alias;',
      "alias.skip('skipped', () => {});",
      "namespace.test.only('focused', () => {});",
      "api.verify.runIf(true)('conditional', () => {});",
      "focused('focused', () => {});",
      "api.focused('focused', () => {});",
      "exclusive('focused', () => {});",
      "verify('ordinary', () => {});",
      "namespace.it('ordinary', () => {});",
      'unrelated.only();',
      'api.unrelated.skip();',
    ].join('\n'),
  });
  const diagnostics = testPolicyDiagnostics(root, registry, limits).filter(
    (item) => item.ruleId === 'POLICY-002' && item.path === 'packages/a/test/example.test.ts',
  );
  expect(diagnostics.map((item) => item.line)).toEqual([5, 6, 7, 8, 9, 10, 11]);
});

it('enforces registered test roots and counts test-d files', () => {
  const files: Record<string, string> = {};
  for (let index = 0; index < 9; index++) files[`packages/a/typetest/case-${index}.test-d.ts`] = '';
  files['tooling/check/test/a/b/c/d/e/deep.test.ts'] = '';
  const diagnostics = testPolicyDiagnostics(fixture(files), registry, limits);
  expect(diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ruleId: 'STRUCT-001', path: 'packages/a/typetest', actual: '9' }),
      expect.objectContaining({
        ruleId: 'STRUCT-004',
        path: 'tooling/check/test/a/b/c/d/e',
        actual: '5',
      }),
    ]),
  );
});

it('enforces test policies in each root suite and colocated fixture', () => {
  const root = fixture({
    'tests/generation/fiber/shared-request/app/client.ts': "import 'missing-dependency';",
    'tests/projects/checkout/services/billing/client.ts': "import 'missing-dependency';",
    'tests/http/go-consumer/server/client.ts': "import 'missing-dependency';",
    'tests/distribution/compatibility.test.ts': "import 'missing-dependency';",
  });
  const diagnostics = testPolicyDiagnostics(root, registry, limits);
  expect(
    diagnostics
      .filter((item) => item.ruleId === 'DEPS-005')
      .map((item) => item.path)
      .toSorted(),
  ).toEqual([
    'tests/distribution/compatibility.test.ts',
    'tests/generation/fiber/shared-request/app/client.ts',
    'tests/http/go-consumer/server/client.ts',
    'tests/projects/checkout/services/billing/client.ts',
  ]);
});

it('rejects private cross-package imports and undeclared test dependencies', () => {
  const root = fixture({
    'package.json': JSON.stringify({ devDependencies: { '@example/b': 'workspace:*' } }),
    'packages/a/test/example.test.ts':
      "import '../../b/src/private';\nimport 'missing-dependency';\nimport '@example/b';",
    'packages/b/src/private.ts': 'export const value = 1;',
    'packages/b/src/index.ts': 'export {}',
  });
  const diagnostics = testPolicyDiagnostics(root, registry, limits);
  expect(diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ruleId: 'MODULE-006', actual: '../../b/src/private' }),
      expect.objectContaining({ ruleId: 'DEPS-005', actual: 'missing-dependency' }),
    ]),
  );
  expect(diagnostics).not.toEqual(
    expect.arrayContaining([expect.objectContaining({ actual: '@example/b' })]),
  );
});

it('permits a package type test to import its own implementation', () => {
  const root = fixture({
    'packages/a/typetest/inference.test-d.ts':
      "import type { Value } from '../src/value';\nexport type Result = Value;",
    'packages/a/src/value.ts': 'export type Value = string;',
  });
  expect(testPolicyDiagnostics(root, registry, limits)).toEqual([]);
});

it('uses configured limits for every test directory constraint', () => {
  const root = fixture({
    'packages/a/test/one.test.ts': '',
    'packages/a/test/two.test.ts': '',
    'packages/a/test/child/nested.test.ts': '',
    'packages/a/test/other/nested.test.ts': '',
  });
  const configured = {
    maxFilesPerDirectory: 1,
    maxSubdirectories: 1,
    maxEntriesPerDirectory: 3,
    maxFeatureDepth: 0,
  };
  const diagnostics = testPolicyDiagnostics(root, registry, configured);
  expect(diagnostics).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ ruleId: 'STRUCT-001', path: 'packages/a/test', expected: '<= 1' }),
      expect.objectContaining({ ruleId: 'STRUCT-002', path: 'packages/a/test', expected: '<= 1' }),
      expect.objectContaining({ ruleId: 'STRUCT-003', path: 'packages/a/test', expected: '<= 3' }),
      expect.objectContaining({
        ruleId: 'STRUCT-004',
        path: 'packages/a/test/child',
        expected: '<= 0',
      }),
    ]),
  );
});
