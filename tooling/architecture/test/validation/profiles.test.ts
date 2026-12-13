import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { moduleCycleDiagnostics } from '../../src/validation/registry/module-cycles';
import { loadPolicies } from '../../src/validation/registry/policy';
import { profileDiagnostics } from '../../src/validation/registry/profiles';
import type { Registry } from '../../src/validation/registry/model';

const roots: string[] = [];
const policy = loadPolicies(process.cwd()).policy;
if (!policy) throw new Error('Repository architecture policy is invalid');

function fixture(): { root: string; registry: Registry } {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-profiles-'));
  roots.push(root);
  const files: Record<string, string> = {
    'package.json': '{}',
    'tsconfig.json': '{}',
    'README.md': '# Example',
    'src/index.ts': "export { value } from './feature';",
    'src/feature/index.ts': "export { value } from './value';",
    'src/feature/value.ts': 'export const value = true;',
  };
  for (const [file, contents] of Object.entries(files)) {
    const target = join(root, 'packages/example', file);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, contents);
  }
  return {
    root,
    registry: {
      version: 1,
      packages: [
        {
          name: '@example/example',
          profile: 'foundation',
          path: 'packages/example',
          dependencies: [],
          entryPoints: ['packages/example/src/index.ts'],
          modules: ['example/feature'],
        },
      ],
      modules: [
        {
          id: 'example/feature',
          package: '@example/example',
          path: 'packages/example/src/feature',
          entryPoints: ['packages/example/src/feature/index.ts'],
          allowedModules: [],
        },
      ],
      externalDependencies: [],
    },
  };
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('accepts a registered, nonempty module and valid profile', () => {
  const { root, registry } = fixture();
  expect(profileDiagnostics(root, policy, registry)).toEqual([]);
  expect(moduleCycleDiagnostics(registry)).toEqual([]);
});

it('reports missing and invalid profiles', () => {
  const { root, registry } = fixture();
  const item = registry.packages[0];
  if (!item) throw new Error('missing fixture');
  for (const profile of [undefined, 'unknown', 'tooling']) {
    if (profile === undefined) delete item.profile;
    else item.profile = profile;
    expect(
      profileDiagnostics(root, policy, registry).some(
        (diagnostic) => diagnostic.ruleId === 'PROFILE-001',
      ),
    ).toBe(true);
  }
});

it('rejects missing required files and unauthorized root entries', () => {
  const { root, registry } = fixture();
  rmSync(join(root, 'packages/example/README.md'));
  writeFileSync(join(root, 'packages/example/rogue.ts'), 'export {};');
  const ids = profileDiagnostics(root, policy, registry).map((item) => item.ruleId);
  expect(ids).toContain('PROFILE-002');
  expect(ids).toContain('PROFILE-003');
});

it('allows a native Go analyzer only when registered with a module manifest', () => {
  const { root, registry } = fixture();
  const owner = registry.packages[0];
  if (!owner) throw new Error('missing fixture');
  const analyzer = join(root, owner.path, 'analyzer');
  mkdirSync(analyzer);
  expect(profileDiagnostics(root, policy, registry).map(({ ruleId }) => ruleId)).toEqual([
    'PROFILE-003',
  ]);
  owner.nativeGoAnalyzer = true;
  expect(profileDiagnostics(root, policy, registry).map(({ ruleId }) => ruleId)).toEqual([
    'PROFILE-002',
  ]);
  writeFileSync(join(analyzer, 'go.mod'), 'module example.test/analyzer\n');
  expect(profileDiagnostics(root, policy, registry)).toEqual([]);
});

it('rejects flat source files and unregistered modules', () => {
  const { root, registry } = fixture();
  writeFileSync(join(root, 'packages/example/src/flat.ts'), 'export {};');
  mkdirSync(join(root, 'packages/example/src/unregistered'));
  const ids = profileDiagnostics(root, policy, registry).map((item) => item.ruleId);
  expect(ids).toContain('MODULE-007');
  expect(ids).toContain('MODULE-008');
});

it('accepts mirrored test directories and rejects unowned test entries', () => {
  const { root, registry } = fixture();
  const test = join(root, 'packages/example/test');
  mkdirSync(join(test, 'feature'), { recursive: true });
  writeFileSync(join(test, 'feature/value.test.ts'), 'export {};');
  expect(
    profileDiagnostics(root, policy, registry).some((item) => item.ruleId === 'PROFILE-006'),
  ).toBe(false);
  writeFileSync(join(test, 'flat.test.ts'), 'export {};');
  expect(
    profileDiagnostics(root, policy, registry).some((item) => item.ruleId === 'PROFILE-006'),
  ).toBe(true);
});
it('rejects missing, invalid and empty module barrels', () => {
  const { root, registry } = fixture();
  const index = join(root, 'packages/example/src/feature/index.ts');
  rmSync(index);
  expect(
    profileDiagnostics(root, policy, registry).some((item) => item.ruleId === 'MODULE-009'),
  ).toBe(true);
  writeFileSync(index, 'const value = 1;');
  expect(
    profileDiagnostics(root, policy, registry).some((item) => item.ruleId === 'MODULE-009'),
  ).toBe(true);
  rmSync(join(root, 'packages/example/src/feature/value.ts'));
  expect(
    profileDiagnostics(root, policy, registry).some((item) => item.ruleId === 'MODULE-010'),
  ).toBe(true);
});

it('rejects profile-incompatible dependencies and missing public entry', () => {
  const { root, registry } = fixture();
  const item = registry.packages[0];
  if (!item) throw new Error('missing fixture');
  item.dependencies.push('@example/adapter');
  item.entryPoints = [];
  registry.packages.push({
    name: '@example/adapter',
    profile: 'adapter',
    path: 'packages/adapter',
    dependencies: [],
    entryPoints: [],
    modules: [],
  });
  const ids = profileDiagnostics(root, policy, registry).map((entry) => entry.ruleId);
  expect(ids).toContain('PROFILE-004');
  expect(ids).toContain('PROFILE-005');
});

it('rejects a registered module dependency cycle', () => {
  const { registry } = fixture();
  const first = registry.modules[0];
  if (!first) throw new Error('missing fixture');
  first.allowedModules.push('example/other');
  registry.modules.push({
    id: 'example/other',
    package: '@example/example',
    path: 'packages/example/src/other',
    entryPoints: [],
    allowedModules: ['example/feature'],
  });
  expect(moduleCycleDiagnostics(registry).some((item) => item.ruleId === 'MODULE-011')).toBe(true);
});
