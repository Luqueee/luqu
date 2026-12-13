import { createHash } from 'node:crypto';
import { constants, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type { Diagnostic, Registry } from './registry/model';

const skipped = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.turbo']);
const sourceExtensions = new Set(['.ts', '.tsx', '.mts', '.cts']);
const astroDeclarations = ['website/.astro/types.d.ts', 'website/.astro/content.d.ts'];
export const rootTestCategories = ['generation', 'projects', 'http', 'distribution'];
function isTestFile(file: string): boolean {
  return (
    /(?:\.test|\.spec)(?:-d)?\.[cm]?tsx?$/.test(file) ||
    file
      .split(path.sep)
      .some((part) => ['test', 'tests', 'typetest', 'fixture', 'fixtures'].includes(part))
  );
}
// Examples are whole projects a reader runs: they keep their own tests and are not production code.
function isExample(file: string): boolean {
  return file.startsWith('examples/') && !file.split('/').some((part) => part.startsWith('.'));
}
function isApprovedTestLocation(file: string, registry: Registry): boolean {
  const typeTest = /\.test-d\.[cm]?tsx?$/.test(file);
  const roots = [
    ...registry.packages.map((item) => item.path),
    ...(registry.toolingRoots ?? []).map((source) => path.posix.dirname(source)),
  ];
  if (roots.some((base) => file.startsWith(`${base}/typetest/`))) return true;
  if (typeTest) return false;
  return (
    (file.startsWith('tests/') && rootTestCategories.includes(file.split('/')[1] ?? '')) ||
    roots.some((base) => file.startsWith(`${base}/test/`))
  );
}
function regularBytes(root: string, file: string): Buffer {
  const absolute = path.resolve(root, file);
  if (
    !absolute.startsWith(`${root}${path.sep}`) ||
    realpathSync(absolute) !== absolute ||
    !lstatSync(absolute).isFile()
  )
    throw new Error('Unsafe artifact path');
  return readFileSync(absolute, { flag: constants.O_RDONLY | constants.O_NOFOLLOW });
}
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}
function webManifest(value: unknown): value is {
  files: Record<string, unknown>;
  sources: unknown[];
} {
  if (
    !object(value) ||
    Object.keys(value).toSorted().join(',') !== 'dependencies,files,generator,sources,version' ||
    value.version !== 1 ||
    value.generator !== 'tinfra-web-model-2' ||
    !object(value.dependencies) ||
    Object.keys(value.dependencies).length !== 0
  )
    return false;
  if (!object(value.files) || !Array.isArray(value.sources) || value.sources.length !== 1)
    return false;
  return ['registry.d.ts,web.json,web.ts', 'discovery.json,registry.d.ts,web.json,web.ts'].includes(
    Object.keys(value.files).toSorted().join(','),
  );
}
function portableSourceId(id: string): boolean {
  return (
    id !== '' &&
    !id.includes('\\') &&
    !/^[A-Za-z]:/.test(id) &&
    id.split('/').every((part) => part !== '' && part !== '.' && part !== '..')
  );
}
function sourceRecord(source: unknown): source is { id: string; sha256: string } {
  return (
    object(source) &&
    Object.keys(source).toSorted().join(',') === 'id,sha256' &&
    typeof source.id === 'string' &&
    typeof source.sha256 === 'string' &&
    /^[a-f0-9]{64}$/.test(source.sha256)
  );
}
function validAutomaticSource(root: string, directory: string, expected: string): boolean {
  const discovery: unknown = JSON.parse(
    regularBytes(root, `${directory}/discovery.json`).toString('utf8'),
  );
  return (
    object(discovery) &&
    'contract' in discovery &&
    sha256(Buffer.from(JSON.stringify(discovery.contract))) === expected
  );
}
function validSource(
  root: string,
  project: string,
  directory: string,
  manifest: { files: Record<string, unknown>; sources: unknown[] },
): boolean {
  const source = manifest.sources[0];
  if (!sourceRecord(source)) return false;
  if (source.id === 'tinfra:automatic-web-discovery')
    return (
      'discovery.json' in manifest.files && validAutomaticSource(root, directory, source.sha256)
    );
  if ('discovery.json' in manifest.files || !portableSourceId(source.id)) return false;
  return sha256(regularBytes(root, path.join(project, source.id))) === source.sha256;
}
function webArtifactPath(parts: string[], marker: number): boolean {
  return (
    marker >= 0 &&
    !parts.slice(0, marker).some((part) => part.startsWith('.')) &&
    parts.length === marker + 3 &&
    /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(parts[marker + 1] ?? '') &&
    ['web.ts', 'registry.d.ts'].includes(parts[marker + 2] ?? '')
  );
}
// Manifest ownership and hashes detect drift, not forgery by a local author.
function ownedWebArtifacts(root: string, file: string): boolean {
  const parts = file.split('/');
  const marker = parts.indexOf('.tinfra');
  if (!webArtifactPath(parts, marker)) return false;
  const project = parts.slice(0, marker).join('/');
  const directory = parts.slice(0, marker + 2).join('/');
  try {
    const manifest: unknown = JSON.parse(
      regularBytes(root, `${directory}/tinfra-manifest.json`).toString('utf8'),
    );
    if (!webManifest(manifest) || !validSource(root, project, directory, manifest)) return false;
    return Object.entries(manifest.files).every(
      ([name, hash]) =>
        typeof hash === 'string' &&
        /^[a-f0-9]{64}$/.test(hash) &&
        sha256(regularBytes(root, `${directory}/${name}`)) === hash,
    );
  } catch {
    return false;
  }
}
function scan(directory: string, root: string, result: string[], links: string[]): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (skipped.has(entry.name)) continue;
    const absolute = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      links.push(path.relative(root, absolute).split(path.sep).join('/'));
      continue;
    }
    if (entry.isDirectory()) {
      scan(absolute, root, result, links);
      continue;
    }
    if (entry.isFile() && sourceExtensions.has(path.extname(entry.name))) {
      const file = path.relative(root, absolute).split(path.sep).join('/');
      if (!astroDeclarations.includes(file)) result.push(file);
    }
  }
}
export function repositorySources(root: string): string[] {
  const files: string[] = [];
  scan(root, root, files, []);
  return files
    .filter((file) => !ownedWebArtifacts(path.resolve(root), file))
    .map((file) => path.join(root, file));
}
function isAuthorizedSource(file: string, authorized: ReadonlySet<string>): boolean {
  return file.startsWith('website/src/') || authorized.has(file);
}
export function separationDiagnostics(
  root: string,
  authorizedSources: string[],
  registry: Registry,
): Diagnostic[] {
  const files: string[] = [];
  const links: string[] = [];
  scan(root, root, files, links);
  const diagnostics: Diagnostic[] = links.map((file) => ({
    ruleId: 'STRUCT-004',
    path: file,
    message: 'Repository source paths must not be hidden behind symlinks.',
  }));
  const authorized = new Set(
    authorizedSources.map((file) => path.relative(root, file).split(path.sep).join('/')),
  );
  for (const file of files.filter((item) => !ownedWebArtifacts(path.resolve(root), item))) {
    if (isExample(file)) continue;
    const test = isTestFile(file);
    if (file.split('/').some((part) => part.startsWith('.')))
      diagnostics.push({
        ruleId: 'STRUCT-007',
        path: file,
        message: 'TypeScript source must not be stored in hidden paths.',
      });
    if (test && !isApprovedTestLocation(file, registry))
      diagnostics.push({
        ruleId: 'STRUCT-005',
        path: file,
        message:
          'Tests must use a designated root tests category or a package/tool test or typetest directory.',
      });
    const underSource = file.split('/').includes('src');
    if (test && underSource)
      diagnostics.push({
        ruleId: 'STRUCT-006',
        path: file,
        message: 'Test source must not be stored under a production src directory.',
      });
    if (!test && !isAuthorizedSource(file, authorized))
      diagnostics.push({
        ruleId: 'STRUCT-007',
        path: file,
        message: 'Production TypeScript must live under an authorized src directory.',
      });
  }
  return diagnostics;
}
