import { execFileSync } from 'node:child_process';
import { chmodSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import ts from 'typescript';
import { distributionPackages } from '../workspaces';
import { buildState } from './build-state';
import { bundleLibrary } from './library-bundle';
import { declarationSpecifier } from './declaration-specifier';

const root = resolve(import.meta.dirname, '../../../..');
const packages = distributionPackages(root);
const state = buildState(root, packages, process.argv.includes('--clean'));
if (state.rebuild) {
  for (const item of packages)
    rmSync(resolve(root, item.path, 'dist'), { recursive: true, force: true });
}

execFileSync(
  resolve(root, 'node_modules/.bin/tsc'),
  [
    '-b',
    ...packages.map((item) => item.path),
    ...(state.rebuild ? ['--force'] : []),
    '--emitDeclarationOnly',
  ],
  {
    cwd: root,
    stdio: 'inherit',
  },
);

function rewriteDeclarations(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      rewriteDeclarations(path);
      continue;
    }
    if (!entry.name.endsWith('.d.ts')) continue;
    const text = readFileSync(path, 'utf8');
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    const replacements: { start: number; end: number; value: string }[] = [];
    function visit(node: ts.Node): void {
      let specifier: ts.Node | undefined;
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        specifier = node.moduleSpecifier;
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
        specifier = node.argument.literal;
      if (specifier && ts.isStringLiteral(specifier) && specifier.text.startsWith('.')) {
        const value = declarationSpecifier(specifier.text, path);
        replacements.push({
          start: specifier.getStart(source) + 1,
          end: specifier.end - 1,
          value,
        });
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
    let output = text;
    for (const replacement of replacements.toReversed()) {
      output =
        output.slice(0, replacement.start) + replacement.value + output.slice(replacement.end);
    }
    if (output !== text) writeFileSync(path, output);
  }
}

for (const [index, item] of packages.entries()) {
  rewriteDeclarations(resolve(root, item.path, 'dist'));
  if (!state.bundle(index)) continue;
  const entryPoints = item.name === 'tinfra' ? [] : item.entries;
  if (item.name === 'tinfra') bundleLibrary(root, item);
  const bin = item.bin ?? [];
  for (const entry of [...entryPoints, ...bin]) {
    execFileSync(
      'bun',
      [
        'build',
        entry.source,
        '--target=node',
        '--format=esm',
        '--packages=external',
        `--outfile=${entry.output}`,
      ],
      { cwd: root, stdio: 'inherit' },
    );
    if (bin.includes(entry)) chmodSync(resolve(root, entry.output), 0o755);
  }
}
state.finish();
