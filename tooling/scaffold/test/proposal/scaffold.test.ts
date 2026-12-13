import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { planScaffold, writeScaffold } from '../../src/proposal/scaffold';

const roots: string[] = [];
const sources = {
  entry: "export { add } from './model';\n",
  implementation: 'export const add = (a: number, b: number): number => a + b;\n',
  test: "import { expect, it } from 'vitest';\nimport { add } from '../../src/request';\nit('adds', () => expect(add(2, 3)).toBe(5));\n",
};

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-scaffold-'));
  roots.push(root);
  mkdirSync(join(root, 'tooling/policies'), { recursive: true });
  writeFileSync(
    join(root, 'tooling/policies/policy.json'),
    JSON.stringify({ profiles: { foundation: {}, adapter: {} } }),
  );
  writeFileSync(
    join(root, 'tooling/policies/registry.json'),
    JSON.stringify({ packages: [{ name: '@tinfra/core', path: 'packages/core' }] }),
  );
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('scaffold', () => {
  it('previews an adapter without mutating the workspace and writes its proposed files', () => {
    const root = fixture();
    const plan = planScaffold(root, {
      kind: 'adapter',
      name: 'http-client',
      profile: 'adapter',
      moduleName: 'request',
      packageEntry: "export { add } from './request';\n",
      ...sources,
    });
    expect(plan.boundary).toMatchObject({
      name: '@tinfra/http-client',
      approval: 'pending',
      dependencies: [],
      allowedModules: [],
    });
    expect(() => readFileSync(join(root, 'packages/adapters/http-client/package.json'))).toThrow();
    writeScaffold(root, plan);
    expect(
      JSON.parse(readFileSync(join(root, 'packages/adapters/http-client/package.json'), 'utf8')),
    ).toMatchObject({
      exports: { '.': { import: './dist/index.js' } },
    });
    expect(readFileSync(join(root, 'packages/adapters/http-client/src/index.ts'), 'utf8')).toBe(
      "export { add } from './request';\n",
    );
    expect(() => writeScaffold(root, plan)).toThrow('Target already exists');
  });

  it('proposes a feature only for a registered owner', () => {
    const root = fixture();
    const plan = planScaffold(root, {
      kind: 'feature',
      name: 'request',
      packageName: '@tinfra/core',
    });
    expect(plan.boundary).toMatchObject({
      id: '@tinfra/core/request',
      allowedModules: [],
      approval: 'pending',
    });
    expect(plan.files).toEqual({});
    expect(() =>
      planScaffold(root, { kind: 'feature', name: 'request', packageName: '@tinfra/unknown' }),
    ).toThrow('not registered');
  });

  it('writes supplied feature source and its test at the proposed boundary', () => {
    const root = fixture();
    const plan = planScaffold(root, {
      kind: 'feature',
      name: 'request',
      packageName: '@tinfra/core',
      ...sources,
    });
    writeScaffold(root, plan);
    expect(readFileSync(join(root, 'packages/core/src/request/model.ts'), 'utf8')).toBe(
      sources.implementation,
    );
    expect(readFileSync(join(root, 'packages/core/test/request/request.test.ts'), 'utf8')).toBe(
      sources.test,
    );
  });
});

describe('scaffold validation', () => {
  it('refuses to write incomplete or empty source proposals', () => {
    const root = fixture();
    const preview = planScaffold(root, {
      kind: 'package',
      name: 'example',
      profile: 'foundation',
      moduleName: 'project',
    });
    expect(() => writeScaffold(root, preview)).toThrow('without supplied');
    expect(() =>
      planScaffold(root, {
        kind: 'package',
        name: 'example',
        profile: 'foundation',
        moduleName: 'project',
        ...sources,
        test: '  ',
      }),
    ).toThrow('must all contain source');
    expect(() => readFileSync(join(root, 'packages/example/package.json'))).toThrow();
  });

  it('rejects unsafe names, existing targets and duplicate package names', () => {
    const root = fixture();
    expect(() =>
      planScaffold(root, {
        kind: 'package',
        name: 'example',
        profile: 'foundation',
        moduleName: 'utils',
      }),
    ).toThrow('non-generic');
    expect(() =>
      planScaffold(root, {
        kind: 'package',
        name: 'example',
        profile: 'unknown',
        moduleName: 'project',
      }),
    ).toThrow('profile');
    expect(() => planScaffold(root, { kind: 'package', name: '../escape' })).toThrow('kebab-case');
    expect(() =>
      planScaffold(root, {
        kind: 'adapter',
        name: 'core',
        profile: 'adapter',
        moduleName: 'request',
      }),
    ).toThrow('already registered');
    mkdirSync(join(root, 'packages/existing'), { recursive: true });
    expect(() =>
      planScaffold(root, {
        kind: 'package',
        name: 'existing',
        profile: 'foundation',
        moduleName: 'project',
      }),
    ).toThrow('already exists');
  });
});
