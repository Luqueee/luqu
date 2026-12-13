import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { checkModuleEdge, checkPackageEdge } from '../../src/validation/edge-policy';
import type { EdgeContext } from '../../src/validation/edge-policy';

it('requires registered module dependencies even through package barrels', () => {
  const root = path.resolve('/workspace');
  const context: EdgeContext = {
    root,
    options: {},
    diagnostics: [],
    registry: {
      version: 1,
      packages: [
        {
          name: '@example/source',
          path: 'packages/source',
          profile: 'adapter',
          dependencies: ['@example/target'],
          entryPoints: ['packages/source/src/index.ts'],
          modules: ['source/client'],
        },
        {
          name: '@example/target',
          path: 'packages/target',
          profile: 'contracts',
          dependencies: [],
          entryPoints: ['packages/target/src/index.ts'],
          modules: ['target/http'],
        },
      ],
      modules: [
        {
          id: 'source/client',
          package: '@example/source',
          path: 'packages/source/src/client',
          entryPoints: ['packages/source/src/client/index.ts'],
          allowedModules: [],
        },
        {
          id: 'target/http',
          package: '@example/target',
          path: 'packages/target/src/http',
          entryPoints: ['packages/target/src/http/index.ts'],
          allowedModules: [],
        },
      ],
      externalDependencies: [],
    },
  };
  const edge = {
    file: path.join(root, 'packages/source/src/client/create.ts'),
    target: path.join(root, 'packages/target/src/index.ts'),
    specifier: '@example/target',
    owners: ['target/http'],
  };
  checkModuleEdge(edge, context);
  expect(context.diagnostics.map((item) => item.ruleId)).toEqual(['MODULE-001']);
  context.diagnostics.length = 0;
  const source = context.registry.modules[0];
  if (!source) throw new Error('missing fixture');
  source.allowedModules.push('target/http');
  checkModuleEdge(edge, context);
  expect(context.diagnostics).toEqual([]);
  checkModuleEdge(
    {
      ...edge,
      target: path.join(root, 'packages/source/src/index.ts'),
      specifier: '@example/source',
    },
    context,
  );
  expect(context.diagnostics.map((item) => item.ruleId)).toEqual(['MODULE-002']);
});

it('permits a declared optional peer only through its registered public subpath', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'tinfra-package-edge-'));
  const source = {
    name: 'source',
    path: 'src-package',
    dependencies: [],
    entryPoints: ['src-package/src/index.ts'],
    modules: [],
  };
  const entry = 'target-package/src/project/index.ts';
  const context: EdgeContext = {
    root,
    options: {},
    diagnostics: [],
    registry: {
      version: 1,
      packages: [
        source,
        {
          name: 'target',
          path: 'target-package',
          dependencies: [],
          entryPoints: [entry],
          modules: [],
        },
      ],
      modules: [],
      externalDependencies: [],
    },
  };
  const edge = {
    file: path.join(root, 'src-package/src/use.ts'),
    target: path.join(root, entry),
    specifier: 'target/project',
  };
  try {
    mkdirSync(path.join(root, source.path));
    checkPackageEdge(edge, context);
    expect(context.diagnostics.map(({ ruleId }) => ruleId)).toEqual(['DEPS-005']);

    writeFileSync(
      path.join(root, source.path, 'package.json'),
      JSON.stringify({
        peerDependencies: { target: '1.0.0' },
        peerDependenciesMeta: { target: { optional: true } },
      }),
    );
    context.diagnostics.length = 0;
    checkPackageEdge(edge, context);
    expect(context.diagnostics).toEqual([]);

    checkPackageEdge({ ...edge, specifier: 'target/private' }, context);
    expect(context.diagnostics.map(({ ruleId }) => ruleId)).toEqual(['MODULE-006']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
