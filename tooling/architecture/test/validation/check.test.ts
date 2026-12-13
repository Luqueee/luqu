import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateArchitecture } from '../../src/validation/check';
import { repositoryProfiles } from './policy-fixture';

const roots: string[] = [];
type FixtureOptions = {
  files?: Record<string, string>;
  registry?: unknown;
  policy?: Record<string, unknown>;
  exceptions?: unknown;
};
function fixture(options: FixtureOptions = {}): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tinfra-architecture-'));
  roots.push(root);
  mkdirSync(path.join(root, 'tooling/policies'), { recursive: true });
  mkdirSync(path.join(root, 'packages/core/src'), { recursive: true });
  writeFileSync(
    path.join(root, 'packages/core/package.json'),
    JSON.stringify({
      name: '@tinfra/core',
      dependencies: {},
      exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
    }),
  );
  writeFileSync(path.join(root, 'packages/core/README.md'), '# Core');
  writeFileSync(path.join(root, 'packages/core/tsconfig.json'), '{}');
  const registry = options.registry ?? {
    version: 1,
    packages: [
      {
        name: '@tinfra/core',
        profile: 'foundation',
        path: 'packages/core',
        dependencies: [],
        entryPoints: ['packages/core/src/index.ts'],
        modules: ['core'],
      },
    ],
    modules: [
      {
        id: 'core',
        package: '@tinfra/core',
        path: 'packages/core/src/core',
        entryPoints: ['packages/core/src/core/index.ts'],
        allowedModules: [],
      },
    ],
    externalDependencies: [],
  };
  const policy = {
    version: 1,
    production: {
      maxFilesPerDirectory: 8,
      maxSubdirectories: 6,
      maxEntriesPerDirectory: 10,
      maxFeatureDepth: 4,
      maxFileLines: 250,
      maxFunctionLines: 50,
      maxComplexity: 10,
      maxNesting: 3,
      maxParameters: 4,
    },
    tests: {
      maxFilesPerDirectory: 8,
      maxSubdirectories: 6,
      maxEntriesPerDirectory: 10,
      maxFeatureDepth: 4,
    },
    dependencies: {
      defaultPolicy: 'deny',
      allowCycles: false,
      allowNonLiteralDynamicImports: false,
    },
    barrels: { allowWildcard: false, allowExecutableStatements: false, allowDefaultExport: false },
    profiles: repositoryProfiles(),
    exceptions: 'exceptions.json',
    ...options.policy,
  };
  writeFileSync(path.join(root, 'tooling/policies/policy.json'), JSON.stringify(policy));
  writeFileSync(path.join(root, 'tooling/policies/registry.json'), JSON.stringify(registry));
  writeFileSync(
    path.join(root, 'tooling/policies/exceptions.json'),
    JSON.stringify(options.exceptions ?? []),
  );
  const files = options.files ?? {
    'packages/core/src/index.ts': "export { core } from './core';\n",
    'packages/core/src/core/index.ts': "export { core } from './value';\n",
    'packages/core/src/core/value.ts': 'export const core = true;\n',
  };
  for (const [file, contents] of Object.entries(files)) {
    const absolute = path.join(root, file);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, contents);
  }
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('validateArchitecture', () => {
  it('accepts a known-good minimal registered package', () => {
    expect(validateArchitecture(fixture())).toEqual([]);
  });

  it('rejects production TypeScript outside registered source roots', () => {
    const root = fixture({
      files: {
        'packages/core/src/index.ts': "export { core } from './core';",
        'packages/core/src/core/index.ts': "export { core } from './value';",
        'packages/core/src/core/value.ts': 'export const core = true;',
        'rogue.ts': 'export const rogue = true;',
        'packages/unregistered/src/hidden.ts': 'export const hidden = true;',
      },
    });
    expect(
      validateArchitecture(root)
        .filter((item) => item.ruleId === 'STRUCT-007')
        .map((item) => item.path),
    ).toEqual(['packages/unregistered/src/hidden.ts', 'rogue.ts']);
  });

  it('authorizes the Astro site source but not other TypeScript in its tree', () => {
    const root = fixture({
      files: {
        'website/src/content.config.ts': 'export const content = true;',
        'website/.astro/types.d.ts': 'export declare const generated: true;',
        'website/.astro/content.d.ts': 'export declare const generated: true;',
        'website/.astro/extra.ts': 'export const extra = true;',
        'website/src/.hidden/extra.ts': 'export const extra = true;',
        'website/extra.ts': 'export const extra = true;',
      },
    });
    const rejected = validateArchitecture(root)
      .filter((item) => item.ruleId === 'STRUCT-007')
      .map((item) => item.path);
    expect([...new Set(rejected)]).toEqual([
      'website/.astro/extra.ts',
      'website/extra.ts',
      'website/src/.hidden/extra.ts',
    ]);
  });

  it('reports malformed TypeScript rather than silently accepting it', () => {
    const diagnostics = validateArchitecture(
      fixture({ files: { 'packages/core/src/index.ts': 'export {' } }),
    );
    expect(
      diagnostics.some((item) => item.ruleId === 'DEPS-002' && item.message.includes('syntax')),
    ).toBe(true);
  });

  it('detects dynamic imports in tooling roots', () => {
    const registry = {
      version: 1,
      packages: [
        {
          name: '@tinfra/core',
          path: 'packages/core',
          dependencies: [],
          entryPoints: ['packages/core/src/index.ts'],
          modules: ['core'],
        },
      ],
      modules: [
        {
          id: 'core',
          package: '@tinfra/core',
          path: 'packages/core/src',
          entryPoints: ['packages/core/src/index.ts'],
          allowedModules: [],
        },
      ],
      toolingRoots: ['tooling/distribution/src'],
      externalDependencies: [],
    };
    const root = fixture({
      registry,
      files: {
        'packages/core/src/index.ts': "export { core } from './core';",
        'packages/core/src/core.ts': 'export const core = true;',
        'tooling/distribution/src/build.ts': "const name = './part'; void import(name);",
      },
    });
    expect(
      validateArchitecture(root).some(
        (item) => item.ruleId === 'DEPS-001' && item.path === 'tooling/distribution/src/build.ts',
      ),
    ).toBe(true);
  });
});

describe('dependency boundaries', () => {
  it('resolves TS-config aliases, re-export chains, and type-only edges', () => {
    const root = fixture({
      files: {
        'packages/core/src/index.ts': "export { value } from '@feature';\n",
        'packages/core/src/feature/index.ts': "export { value } from './value';\n",
        'packages/core/src/feature/value.ts':
          "import type { Other } from './types';\nexport const value: Other = 'ok';\n",
        'packages/core/src/feature/types.ts': 'export type Other = string;\n',
      },
      registry: {
        version: 1,
        packages: [
          {
            name: '@tinfra/core',
            profile: 'foundation',
            path: 'packages/core',
            dependencies: [],
            entryPoints: ['packages/core/src/index.ts'],
            modules: ['feature'],
          },
        ],
        modules: [
          {
            id: 'feature',
            package: '@tinfra/core',
            path: 'packages/core/src/feature',
            entryPoints: ['packages/core/src/feature/index.ts'],
            allowedModules: [],
          },
        ],
        externalDependencies: [],
      },
    });
    writeFileSync(
      path.join(root, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          module: 'ESNext',
          moduleResolution: 'Bundler',
          baseUrl: '.',
          paths: { '@feature': ['packages/core/src/feature'] },
        },
      }),
    );
    expect(validateArchitecture(root)).toEqual([]);
  });

  it('rejects wildcard and executable barrel exports', () => {
    const diagnostics = validateArchitecture(
      fixture({
        files: {
          'packages/core/src/index.ts':
            "export * from './thing';\nexport const sideEffect = true;\n",
          'packages/core/src/thing.ts': 'export const value = 1;\n',
        },
      }),
    );
    expect(diagnostics.map((item) => item.ruleId)).toEqual(
      expect.arrayContaining(['EXPORT-001', 'EXPORT-003']),
    );
  });
});

describe('relative import policy', () => {
  it('rejects explicit extensions and explicit index imports', () => {
    const diagnostics = validateArchitecture(
      fixture({
        files: {
          'packages/core/src/index.ts': "import './thing.js';\nimport './index';\n",
          'packages/core/src/thing.ts': 'export {};\n',
        },
      }),
    );
    expect(diagnostics.map((item) => item.ruleId)).toEqual(
      expect.arrayContaining(['MODULE-004', 'MODULE-005']),
    );
    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ ruleId: 'MODULE-004', line: 1, column: 8 }),
        expect.objectContaining({ ruleId: 'MODULE-005', line: 2, column: 8 }),
      ]),
    );
  });

  it('rejects explicit extensions in import type expressions', () => {
    const diagnostics = validateArchitecture(
      fixture({
        files: {
          'packages/core/src/index.ts': "export type { Value } from './value';",
          'packages/core/src/value.ts': "export type Value = import('./other.ts').Other;",
          'packages/core/src/other.ts': 'export type Other = string;',
        },
      }),
    );
    expect(diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ruleId: 'MODULE-004',
          path: 'packages/core/src/value.ts',
          line: 1,
        }),
      ]),
    );
  });
});

describe('dependency and structural violations', () => {
  it('rejects unknown external imports and non-literal dynamic imports', () => {
    const diagnostics = validateArchitecture(
      fixture({
        files: {
          'packages/core/src/index.ts':
            "import 'unlisted-package';\nconst name = './core';\nvoid import(name);\n",
        },
      }),
    );
    expect(diagnostics.map((item) => item.ruleId)).toEqual(
      expect.arrayContaining(['DEPS-001', 'DEPS-004']),
    );
  });

  it('rejects cycles including type edges', () => {
    const diagnostics = validateArchitecture(
      fixture({
        files: {
          'packages/core/src/index.ts': "export type { A } from './core';\n",
          'packages/core/src/core/index.ts': "export type { A } from './a';\n",
          'packages/core/src/core/a.ts': "import type { B } from './b';\nexport type A = B;\n",
          'packages/core/src/core/b.ts': "import type { A } from './a';\nexport type B = A;\n",
        },
      }),
    );
    expect(diagnostics.some((item) => item.ruleId === 'DEPS-006')).toBe(true);
  });

  it('rejects production/test path mixing and production imports of tests', () => {
    const diagnostics = validateArchitecture(
      fixture({
        files: {
          'packages/core/src/index.ts':
            "import { helper } from '../test/helper';\nexport { helper };\n",
          'packages/core/test/helper.ts': 'export const helper = true;\n',
          'packages/core/src/bad.test.ts': 'export {};\n',
        },
      }),
    );
    expect(diagnostics.map((item) => item.ruleId)).toEqual(
      expect.arrayContaining(['MODULE-003', 'STRUCT-006']),
    );
  });

  it('rejects invalid registry fields and unapproved package dependencies', () => {
    const root = fixture({
      registry: {
        version: 1,
        packages: [],
        modules: [],
        externalDependencies: [],
        unexpected: true,
      },
    });
    expect(validateArchitecture(root).some((item) => item.ruleId === 'POLICY-001')).toBe(true);
  });

  it('rejects symlinks and structural overages', () => {
    const files: Record<string, string> = { 'packages/core/src/index.ts': 'export {};\n' };
    for (let index = 0; index < 9; index++)
      files[`packages/core/src/f${index}.ts`] = 'export {};\n';
    const root = fixture({ files });
    mkdirSync(path.join(root, 'outside'));
    writeFileSync(path.join(root, 'outside/hidden.ts'), 'export {};');
    symlinkSync(path.join(root, 'outside'), path.join(root, 'packages/core/src/linked'));
    expect(validateArchitecture(root).map((item) => item.ruleId)).toEqual(
      expect.arrayContaining(['STRUCT-001', 'STRUCT-004']),
    );
  });

  it('fails closed for expired and unused exceptions', () => {
    const root = fixture({
      exceptions: [
        {
          ruleId: 'SIZE-001',
          path: 'packages/core/src/index.ts',
          reason: 'large cohesive mapper',
          owner: 'maintainer',
          issue: 'TINFRA-1',
          expires: '2020-01-01',
        },
      ],
    });
    expect(validateArchitecture(root).some((item) => item.ruleId === 'POLICY-001')).toBe(true);
  });
});
