import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { Diagnostic } from '../registry/model';
import { children, folder } from './engines';

/**
 * What every driver folder of a family has: files (`loader.ts` exists only when a client library
 * loads lazily) and the tests mirrored under `test/<driver>/`. Only a relational driver has a dialect.
 */
const families = {
  relational: {
    files: {
      required: ['index', 'driver', 'dialect', 'catalog', 'isolation', 'errors'],
      optional: ['loader'],
    },
    tests: ['dialect', 'catalog', 'conformance'],
  },
  keyvalue: {
    files: { required: ['index', 'driver', 'errors'], optional: ['loader'] },
    tests: ['conformance'],
  },
  document: {
    files: { required: ['index', 'driver', 'errors'], optional: ['loader'] },
    tests: ['conformance'],
  },
};
type Family = keyof typeof families;

/** A runtime import means the file could do I/O; a dialect only imports types. */
function valueImports(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  return source.statements
    .filter(ts.isImportDeclaration)
    .filter((statement) => {
      const clause = statement.importClause;
      if (!clause) return true;
      if (clause.isTypeOnly) return false;
      const named = clause.namedBindings;
      const onlyTypes =
        !clause.name &&
        named &&
        ts.isNamedImports(named) &&
        named.elements.every((e) => e.isTypeOnly);
      return !onlyTypes;
    })
    .map((statement) => statement.moduleSpecifier.getText(source));
}

function driverDiagnostics(root: string, dir: string, tests: string, family: Family): Diagnostic[] {
  const { files, tests: requiredTests } = families[family];
  const missing = requiredTests
    .filter((name) => !existsSync(path.join(root, tests, `${name}.test.ts`)))
    .map((name) => ({
      ruleId: 'DRIVER-002',
      path: `${tests}/${name}.test.ts`,
      message: `Missing test: every driver has ${requiredTests.join(', ')} tests (conformance runs the shared suite).`,
    }));
  if (
    existsSync(path.join(root, dir, 'loader.ts')) &&
    !existsSync(path.join(root, tests, 'loader.test.ts'))
  )
    missing.push({
      ruleId: 'DRIVER-002',
      path: `${tests}/loader.test.ts`,
      message: `Missing test: ${dir}/loader.ts must have it, mirrored under test/.`,
    });
  const dialect = path.join(root, dir, 'dialect.ts');
  const impure =
    family === 'relational' && existsSync(dialect)
      ? valueImports(dialect).map((specifier) => ({
          ruleId: 'DRIVER-003',
          path: `${dir}/dialect.ts`,
          message: `A dialect is pure and imports only types; found a runtime import of ${specifier}.`,
        }))
      : [];
  return [...folder(root, dir, 'DRIVER-001', files), ...missing, ...impure];
}

/** Driver implementations share a folder shape, mirrored tests and a pure dialect. */
export function driverShapeDiagnostics(
  root: string,
  registry: {
    readonly packages: readonly { readonly profile?: string | undefined; readonly path: string }[];
    readonly modules?: readonly { readonly path: string; readonly family?: Family }[];
  },
): Diagnostic[] {
  const layouts = [
    {
      source: 'packages/tinfra/src/infrastructure/drivers',
      tests: 'packages/tinfra/test/infrastructure/drivers',
    },
    ...registry.packages
      .filter((pkg) => pkg.profile === 'driver')
      .map(({ path: packagePath }) => ({
        source: `${packagePath}/src`,
        tests: `${packagePath}/test`,
      })),
  ];
  return layouts.flatMap((layout) =>
    children(root, layout.source).flatMap((driver) => {
      const dir = `${layout.source}/${driver}`;
      return driverDiagnostics(
        root,
        dir,
        `${layout.tests}/${driver}`,
        registry.modules?.find((m) => m.path === dir)?.family ?? 'relational',
      );
    }),
  );
}
