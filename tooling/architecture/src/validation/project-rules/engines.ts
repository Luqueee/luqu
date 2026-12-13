import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { Diagnostic } from '../registry/model';

/** Names every engine folder may hold; the ones in `required` must exist. */
const engineFiles = { required: ['index', 'ENGINE'], optional: ['model'] };
/** Names every transport folder (`cli`, `api`) may hold. */
const transportFiles = {
  required: ['index', 'runtime', 'adapter'],
  optional: ['loader', 'model', 'client', 'streams'],
};

type Listing = { files: string[]; dirs: string[] };

function list(root: string, dir: string): Listing {
  const entries = readdirSync(path.join(root, dir), { withFileTypes: true });
  const files = entries.filter((e) => e.isFile() && e.name.endsWith('.ts'));
  return {
    files: files.map((e) => e.name.slice(0, -3)),
    dirs: entries.filter((e) => e.isDirectory()).map((e) => e.name),
  };
}

export function children(root: string, dir: string): string[] {
  return existsSync(path.join(root, dir)) ? list(root, dir).dirs.toSorted() : [];
}

export function folder(
  root: string,
  dir: string,
  rule: string,
  names: { required: string[]; optional: string[] },
): Diagnostic[] {
  const present = list(root, dir).files;
  const allowed = new Set([...names.required, ...names.optional]);
  return [
    ...names.required
      .filter((name) => !present.includes(name))
      .map((name) => ({
        ruleId: rule,
        path: dir,
        message: `Missing ${name}.ts; every folder of this kind has the same files.`,
      })),
    ...present
      .filter((name) => !allowed.has(name))
      .map((name) => ({
        ruleId: rule,
        path: `${dir}/${name}.ts`,
        message: `Unexpected file name; allowed: ${[...allowed].toSorted().join(', ')}.`,
      })),
  ];
}

type Mirrored = { readonly source: string; readonly tests: string };
const infrastructure = 'packages/tinfra/src/infrastructure';
function transportDiagnostics(root: string, layout: Mirrored, engine: string, transport: string) {
  const dir = `${layout.source}/engines/${engine}/${transport}`;
  const tests = `${layout.tests}/engines/${engine}/${transport}`;
  const hasLoader = existsSync(path.join(root, dir, 'loader.ts'));
  return [
    ...folder(root, dir, 'ENGINE-002', transportFiles),
    ...['runtime', ...(hasLoader ? ['loader'] : [])]
      .filter((name) => !existsSync(path.join(root, tests, `${name}.test.ts`)))
      .map((name) => ({
        ruleId: 'ENGINE-003',
        path: `${tests}/${name}.test.ts`,
        message: `Missing test: ${dir}/${name}.ts must have it, mirrored under test/.`,
      })),
  ];
}

function browserEngineDiagnostics(root: string, dir: string): Diagnostic[] {
  if (!existsSync(path.join(root, dir))) return [];
  const dirs = children(root, dir);
  const unexpectedEntries = (folderPath: string, allowedDirs: string[]): Diagnostic[] =>
    readdirSync(path.join(root, folderPath), { withFileTypes: true })
      .filter((entry) =>
        entry.isDirectory()
          ? !allowedDirs.includes(entry.name)
          : !entry.isFile() || !entry.name.endsWith('.ts'),
      )
      .map((entry) => ({
        ruleId: 'ENGINE-001',
        path: `${folderPath}/${entry.name}`,
        message: 'Unexpected entry in browser engines.',
      }));
  return [
    ...folder(root, dir, 'ENGINE-001', { required: ['index', 'lifecycle'], optional: [] }),
    ...unexpectedEntries(dir, dirs),
    ...dirs.flatMap((engine) => {
      const engineDir = `${dir}/${engine}`;
      if (engine === 'shared')
        return [
          ...folder(root, engineDir, 'ENGINE-001', {
            required: ['chromium-semantic'],
            optional: ['chrome-for-testing', 'installer', 'provision'],
          }),
          ...unexpectedEntries(engineDir, []),
        ];
      return [
        ...folder(root, engineDir, 'ENGINE-001', {
          required: ['playwright', 'puppeteer'].includes(engine)
            ? ['driver', 'event', 'page']
            : ['driver', 'events', 'page'].map((name) => `${engine}-${name}`),
          optional: ['playwright', 'puppeteer'].includes(engine) ? ['locators'] : [],
        }),
        ...unexpectedEntries(engineDir, []),
      ];
    }),
  ];
}

function engineDiagnostics(root: string, layout: Mirrored): Diagnostic[] {
  const infra = layout.source === infrastructure;
  const dir = `${layout.source}/engines`;
  return children(root, dir).flatMap((engine) => {
    if (infra && (engine === 'build' || engine === 'compose')) return [];
    const engineDir = `${dir}/${engine}`;
    const names = {
      required: engineFiles.required.map((name) => (name === 'ENGINE' ? engine : name)),
      optional: engineFiles.optional,
    };
    return [
      ...folder(root, engineDir, 'ENGINE-001', names),
      ...children(root, engineDir)
        .filter((transport) => !(infra && engine === 'docker' && transport === 'reaper'))
        .flatMap((transport) => transportDiagnostics(root, layout, engine, transport)),
    ];
  });
}

function isResourceCall(node: ts.Expression | undefined): boolean {
  return (
    node !== undefined &&
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'defineContainerResource'
  );
}

/** The exported value names of a file, and the ones created with `defineContainerResource`. */
function exportsOf(file: string): { values: string[]; resources: string[] } {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const declarations = source.statements
    .filter(ts.isVariableStatement)
    .filter((s) => s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
    .flatMap((s) => [...s.declarationList.declarations])
    .filter((d) => ts.isIdentifier(d.name));
  const name = (d: ts.VariableDeclaration) => d.name.getText(source);
  return {
    values: declarations.map(name),
    resources: declarations.filter((d) => isResourceCall(d.initializer)).map(name),
  };
}

function resourceDiagnostics(root: string, layout: Mirrored): Diagnostic[] {
  const out: Diagnostic[] = [];
  const dir = `${layout.source}/resources`;
  const catalog = existsSync(path.join(root, dir, 'index.ts'))
    ? readFileSync(path.join(root, dir, 'index.ts'), 'utf8')
    : '';
  for (const category of children(root, dir)) {
    for (const name of list(root, `${dir}/${category}`).files) {
      const file = `${dir}/${category}/${name}.ts`;
      const { values, resources } = exportsOf(path.join(root, file));
      if (values.length !== 1 || resources.length !== 1)
        out.push({
          ruleId: 'RESOURCE-001',
          path: file,
          message:
            'A resource file exports exactly one value, created with defineContainerResource.',
        });
      if (!catalog.includes(`'./${category}/${name}'`))
        out.push({
          ruleId: 'RESOURCE-002',
          path: `${dir}/index.ts`,
          message: `The catalog does not export ${category}/${name}; every resource must be listed.`,
        });
      if (!existsSync(path.join(root, layout.tests, 'resources', category, `${name}.test.ts`)))
        out.push({
          ruleId: 'RESOURCE-003',
          path: `${layout.tests}/resources/${category}/${name}.test.ts`,
          message: `Missing test for ${file}, mirrored under test/.`,
        });
    }
  }
  return out;
}

/** Validate container and browser ports where their implementations live. */
export function engineShapeDiagnostics(root: string): Diagnostic[] {
  const layouts = [
    { source: infrastructure, tests: 'packages/tinfra/test/infrastructure' },
    ...children(root, 'packages').map((name) => ({
      source: `packages/${name}/src`,
      tests: `packages/${name}/test`,
    })),
  ];
  return [
    ...browserEngineDiagnostics(root, 'packages/tinfra/src/protocols/clients/web-engines'),
    ...layouts.flatMap((layout) => [
      ...engineDiagnostics(root, layout),
      ...resourceDiagnostics(root, layout),
    ]),
  ];
}
