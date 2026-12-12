import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import type { Diagnostic, PackageRecord, Policy, Registry } from '../registry/model';
import { rootTestCategories } from '../separation';
import { imports } from './imports';
import { entrySpecifier } from './manifest';
import { testSelectionDiagnostics } from './test-selection';

const sourceExtension = /\.[cm]?tsx?$/;
const relative = (root: string, file: string): string =>
  path.relative(root, file).split(path.sep).join('/');

function testRoots(root: string, registry: Registry): string[] {
  const roots = registry.packages.flatMap((item) =>
    ['test', 'typetest'].map((name) => `${item.path}/${name}`),
  );
  for (const source of registry.toolingRoots ?? []) {
    const base = path.posix.dirname(source);
    roots.push(`${base}/test`, `${base}/typetest`);
  }
  roots.push(...rootTestCategories.map((name) => `tests/${name}`));
  return roots.map((name) => path.join(root, name)).filter((name) => existsSync(name));
}

type DirectoryContext = {
  root: string;
  testRoot: string;
  files: string[];
  diagnostics: Diagnostic[];
  limits: Policy['tests'];
};
function inspectDirectory(directory: string, context: DirectoryContext): void {
  const { root, testRoot, files, diagnostics, limits } = context;
  const entries = readdirSync(directory, { withFileTypes: true });
  const sourceFiles = entries.filter((entry) => entry.isFile() && sourceExtension.test(entry.name));
  const children = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'));
  const counts = [
    ['STRUCT-001', sourceFiles.length, limits.maxFilesPerDirectory],
    ['STRUCT-002', children.length, limits.maxSubdirectories],
    ['STRUCT-003', sourceFiles.length + children.length, limits.maxEntriesPerDirectory],
    [
      'STRUCT-004',
      path.relative(testRoot, directory).split(path.sep).filter(Boolean).length,
      limits.maxFeatureDepth,
    ],
  ] as const;
  for (const [ruleId, actual, limit] of counts) {
    if (actual > limit)
      diagnostics.push({
        ruleId,
        path: relative(root, directory),
        actual: String(actual),
        expected: `<= ${limit}`,
        message: 'Test directory exceeds structural limit.',
      });
  }
  for (const entry of sourceFiles) files.push(path.join(directory, entry.name));
  for (const child of children) inspectDirectory(path.join(directory, child.name), context);
}

function owner(file: string, registry: Registry, root: string): PackageRecord | undefined {
  return registry.packages
    .filter((item) => file.startsWith(`${path.resolve(root, item.path)}${path.sep}`))
    .toSorted((a, b) => b.path.length - a.path.length)[0];
}
function packageName(specifier: string): string {
  return specifier.startsWith('@')
    ? specifier.split('/').slice(0, 2).join('/')
    : (specifier.split('/')[0] ?? specifier);
}
function manifestDeclares(file: string, name: string): boolean {
  if (!existsSync(file)) return false;
  const manifest: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (typeof manifest !== 'object' || manifest === null) return false;
  return ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].some(
    (key) => {
      const deps: unknown = Reflect.get(manifest, key);
      return typeof deps === 'object' && deps !== null && name in deps;
    },
  );
}
function declared(root: string, directory: string, name: string): boolean {
  return [...new Set([directory, root])].some((base) =>
    manifestDeclares(path.join(base, 'package.json'), name),
  );
}
function publicSpecifier(item: PackageRecord, specifier: string): boolean {
  return item.entryPoints.some((entry) => specifier === entrySpecifier(item, entry));
}
type ImportContext = {
  root: string;
  registry: Registry;
  options: ts.CompilerOptions;
  diagnostics: Diagnostic[];
};
function checkTestDependency(
  file: string,
  specifier: string,
  target: string | undefined,
  context: ImportContext,
): void {
  const { root, registry, diagnostics } = context;
  if (specifier.startsWith('.') || specifier.startsWith('#')) {
    if (!target)
      diagnostics.push({
        ruleId: 'DEPS-002',
        path: relative(root, file),
        actual: specifier,
        message: 'Test import cannot be resolved.',
      });
    return;
  }
  const sourceOwner = owner(file, registry, root);
  const workspace = registry.packages.find((item) => packageName(specifier) === item.name);
  const base = sourceOwner ? path.join(root, sourceOwner.path) : root;
  if (!(workspace && workspace === sourceOwner) && !declared(root, base, packageName(specifier)))
    diagnostics.push({
      ruleId: 'DEPS-005',
      path: relative(root, file),
      actual: specifier,
      message: 'Test dependencies must be declared in a package or workspace manifest.',
    });
}
function inspectImport(file: string, specifier: string, context: ImportContext): void {
  if (specifier.startsWith('node:')) return;
  const { root, registry, options, diagnostics } = context;
  const sourceOwner = owner(file, registry, root);
  const workspace = registry.packages.find((item) => packageName(specifier) === item.name);
  const resolved = ts.resolveModuleName(specifier, file, options, ts.sys).resolvedModule;
  const target = resolved ? path.resolve(resolved.resolvedFileName) : undefined;
  const targetOwner = workspace ?? (target ? owner(target, registry, root) : undefined);
  if (targetOwner && targetOwner !== sourceOwner && !publicSpecifier(targetOwner, specifier)) {
    diagnostics.push({
      ruleId: 'MODULE-006',
      path: relative(root, file),
      actual: specifier,
      message: 'Tests must use public package entries across workspaces.',
    });
  }
  checkTestDependency(file, specifier, target, context);
}
export function testPolicyDiagnostics(
  root: string,
  registry: Registry,
  limits: Policy['tests'],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const files: string[] = [];
  for (const testRoot of testRoots(root, registry))
    inspectDirectory(testRoot, { root, testRoot, files, diagnostics, limits });
  const configPath = ts.findConfigFile(root, (file) => ts.sys.fileExists(file));
  const config = configPath
    ? ts.readConfigFile(configPath, (file) => ts.sys.readFile(file))
    : undefined;
  const options =
    configPath && config && !config.error
      ? ts.parseJsonConfigFileContent(config.config, ts.sys, path.dirname(configPath)).options
      : { moduleResolution: ts.ModuleResolutionKind.Bundler };
  for (const file of files) {
    const source = ts.createSourceFile(
      file,
      readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    diagnostics.push(...testSelectionDiagnostics(source, root));
    for (const specifier of imports(source, root, diagnostics))
      inspectImport(file, specifier, { root, registry, options, diagnostics });
  }
  return diagnostics;
}
