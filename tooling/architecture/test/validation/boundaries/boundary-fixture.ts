import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repositoryProfiles } from '../policy-fixture';
const roots: string[] = [];
function fixturePolicy(policy?: { tests?: unknown; toolingRoots?: string[] }): object {
  return {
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
    tests: policy
      ? policy.tests
      : {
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
  };
}
function fixtureRegistry(toolingRoots: string[] | undefined): object {
  return {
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
    toolingRoots,
    externalDependencies: ['fixture-lib'],
  };
}
export function fixture(
  files: Record<string, string>,
  policy?: { tests?: unknown; toolingRoots?: string[] },
): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tinfra-boundaries-'));
  roots.push(root);
  const write = (file: string, value: unknown): void => {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value));
  };
  write('tooling/policies/policy.json', fixturePolicy(policy));
  write('tooling/policies/exceptions.json', []);
  write('tooling/policies/registry.json', fixtureRegistry(policy?.toolingRoots));
  write('packages/core/package.json', {
    name: '@tinfra/core',
    exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
  });
  write('packages/core/README.md', '# Core');
  write('packages/core/tsconfig.json', '{}');
  write('tsconfig.json', {
    compilerOptions: {
      module: 'ESNext',
      moduleResolution: 'Bundler',
      baseUrl: '.',
      resolveJsonModule: true,
      paths: { '@private': ['packages/core/src/feature/value'] },
    },
  });
  write('packages/core/src/index.ts', "export type { Value } from './feature';");
  write('packages/core/src/feature/index.ts', "export type { Value } from './value';");
  write('packages/core/src/feature/value.ts', 'export type Value = string;');
  for (const [file, contents] of Object.entries(files)) write(file, contents);
  return root;
}

export function cleanupFixtures(): void {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
}
