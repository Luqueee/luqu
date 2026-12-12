import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Diagnostic, PackageRecord } from '../registry/model';

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function readManifest(root: string, item: PackageRecord): unknown {
  return JSON.parse(readFileSync(path.join(root, item.path, 'package.json'), 'utf8'));
}
function optionalPeer(manifest: Record<string, unknown>, name: string): boolean {
  const meta = object(manifest.peerDependenciesMeta)
    ? manifest.peerDependenciesMeta[name]
    : undefined;
  return (
    object(manifest.peerDependencies) &&
    name in manifest.peerDependencies &&
    object(meta) &&
    meta.optional === true
  );
}
export function declaresOptionalPeer(root: string, item: PackageRecord, name: string): boolean {
  try {
    const manifest = readManifest(root, item);
    return object(manifest) && optionalPeer(manifest, name);
  } catch {
    return false;
  }
}
export function declaresDependency(root: string, item: PackageRecord, name: string): boolean {
  try {
    const manifest = readManifest(root, item);
    return (
      object(manifest) &&
      ((object(manifest.dependencies) && name in manifest.dependencies) ||
        optionalPeer(manifest, name))
    );
  } catch {
    return true;
  }
}
function exportName(item: PackageRecord, source: string): string {
  return (
    item.exportNames?.[source] ?? (source === 'index' ? '.' : `./${source.replace(/\/index$/, '')}`)
  );
}
export function entrySpecifier(item: PackageRecord, entry: string): string {
  const source = path.posix.relative(`${item.path}/src`, entry).replace(/\.ts$/, '');
  const name = exportName(item, source);
  return name === '.' ? item.name : `${item.name}/${name.slice(2)}`;
}
function matchesEntries(
  exports: Record<string, unknown>,
  item: PackageRecord,
  expected: Map<string, string>,
): boolean {
  const sources = new Set(expected.values());
  return (
    Object.keys(exports).length === expected.size &&
    expected.size === item.entryPoints.length &&
    Object.keys(item.exportNames ?? {}).every((source) => sources.has(source))
  );
}
export function manifestDiagnostics(
  item: PackageRecord,
  manifest: Record<string, unknown>,
): Diagnostic[] {
  const file = `${item.path}/package.json`;
  const exports = manifest.exports;
  const expected = new Map(
    item.entryPoints.map((entry) => {
      const source = path.posix.relative(`${item.path}/src`, entry).replace(/\.ts$/, '');
      const subpath = exportName(item, source);
      return [subpath, source] as const;
    }),
  );
  if (!object(exports) || !matchesEntries(exports, item, expected))
    return [
      {
        ruleId: 'EXPORT-004',
        path: file,
        message: 'Manifest exports must exactly match registered public entry points.',
      },
    ];
  const diagnostics: Diagnostic[] = [];
  for (const [key, source] of expected) {
    const conditions = exports[key];
    if (
      !object(conditions) ||
      Object.keys(conditions).length !== 2 ||
      conditions.types !== `./dist/${source}.d.ts` ||
      conditions.import !== `./dist/${source}.js`
    )
      diagnostics.push({
        ruleId: 'EXPORT-004',
        path: file,
        actual: key,
        message:
          'Public exports must map registered entries to explicit types and ESM build artifacts.',
      });
  }
  return diagnostics;
}
