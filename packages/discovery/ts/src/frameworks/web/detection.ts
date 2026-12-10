import { readFile, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { Effect } from 'effect';
import type {
  ProjectFilesPort,
  WebDiscoveryContext,
  WebDiscoveryDiagnostic,
} from '@luqu/discovery';

export function executeWebAnalysis<A>(
  context: WebDiscoveryContext,
  operation: (context: WebDiscoveryContext) => Promise<A>,
): Promise<A> {
  return Effect.runPromise(
    Effect.tryPromise({ try: () => operation(context), catch: (error) => error }),
    { signal: context.signal },
  );
}

export async function readOptional(
  context: WebDiscoveryContext,
  path: string,
): Promise<string | undefined> {
  if (context.files) {
    return context.files.paths.includes(path) ? context.files.read(path) : undefined;
  }
  const absolute = join(context.cwd, path);
  try {
    const stat = await lstat(absolute);
    if (!stat.isFile() || stat.isSymbolicLink()) return undefined;
    return await readFile(absolute, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  }
}

export async function exists(context: WebDiscoveryContext, path: string): Promise<boolean> {
  if (context.files)
    return context.files.paths.some((file) => file === path || file.startsWith(`${path}/`));
  try {
    await lstat(join(context.cwd, path));
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
    throw error;
  }
}

export async function isRegularDirectory(
  context: WebDiscoveryContext,
  path: string,
): Promise<boolean> {
  if (context.files) return context.files.paths.some((file) => file.startsWith(`${path}/`));
  try {
    const stat = await lstat(join(context.cwd, path));
    return stat.isDirectory() && !stat.isSymbolicLink();
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
    throw error;
  }
}

export function projectFileDiagnostics(files: ProjectFilesPort | undefined) {
  const skipped = files?.skipped() ?? [];
  return skipped.length
    ? [
        ...skipped.map((source) => ({
          code: 'PROJECT_FILE_SKIPPED',
          message: 'Project file was omitted or truncated by the configured inspection limits',
          source,
        })),
        {
          code: 'INCOMPLETE_COVERAGE',
          message:
            'Some project files were omitted or truncated by the configured inspection limits',
        },
      ]
    : [];
}

function declaredDependency(manifest: string, packageName: string): unknown {
  const root: unknown = JSON.parse(manifest);
  if (typeof root !== 'object' || root === null) throw new Error('Invalid manifest');
  for (const field of ['dependencies', 'devDependencies']) {
    if (!(field in root)) continue;
    const dependencies: unknown = Reflect.get(root, field);
    if (typeof dependencies === 'object' && dependencies !== null && packageName in dependencies)
      return Reflect.get(dependencies, packageName);
  }
  return undefined;
}

function installedVersion(manifest: string | undefined, packageName: string): unknown {
  if (!manifest) return undefined;
  try {
    const data: unknown = JSON.parse(manifest);
    if (
      typeof data === 'object' &&
      data !== null &&
      'name' in data &&
      data.name === packageName &&
      'version' in data
    )
      return data.version;
  } catch {
    return undefined;
  }
  return undefined;
}

function detectionFailure(
  code: string,
  message: string,
  diagnostics: WebDiscoveryDiagnostic[] = [],
): { matched: false; diagnostics: WebDiscoveryDiagnostic[] } {
  return {
    matched: false,
    diagnostics: [{ code, message, source: 'package.json' }, ...diagnostics],
  };
}

function versionResult(
  context: WebDiscoveryContext,
  packageName: string,
  version: unknown,
  versions: readonly string[],
): { matched: boolean; diagnostics: WebDiscoveryDiagnostic[] } {
  if (typeof version === 'string' && versions.includes(version))
    return { matched: true, diagnostics: [] };
  const known = typeof version === 'string';
  return detectionFailure(
    known ? 'UNSUPPORTED_VERSION' : 'UNVERIFIED_VERSION',
    `${packageName} requires verified version ${versions.join(' or ')}; installed version is ${known ? 'unsupported' : 'unknown'}`,
    projectFileDiagnostics(context.files),
  );
}

export async function detectVersion(
  context: WebDiscoveryContext,
  packageName: string,
  supported: string | readonly string[],
): Promise<{ matched: boolean; diagnostics: WebDiscoveryDiagnostic[] }> {
  context.signal.throwIfAborted();
  const manifest = await readOptional(context, 'package.json');
  if (!manifest) return { matched: false, diagnostics: [] };
  let declared: unknown;
  try {
    declared = declaredDependency(manifest, packageName);
  } catch {
    return detectionFailure(
      'INVALID_MANIFEST',
      'Cannot read the project package manifest',
      projectFileDiagnostics(context.files),
    );
  }
  if (declared === undefined) return { matched: false, diagnostics: [] };
  const installed = context.files?.readInstalledManifest
    ? await context.files.readInstalledManifest(packageName)
    : await readOptional(context, `node_modules/${packageName}/package.json`);
  const version = installedVersion(installed, packageName);
  const versions = typeof supported === 'string' ? [supported] : supported;
  return versionResult(context, packageName, version, versions);
}
