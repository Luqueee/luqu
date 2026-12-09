import { readFile, lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { Effect } from 'effect';
import type { WebDiscoveryContext, WebDiscoveryDiagnostic } from '@luqu/discovery';

export function executeWebAnalysis<A>(
  context: WebDiscoveryContext,
  operation: (context: WebDiscoveryContext) => Promise<A>,
): Promise<A> {
  return Effect.runPromise(
    Effect.tryPromise({ try: () => operation(context), catch: (error) => error }),
    { signal: context.signal },
  );
}

export async function readOptional(path: string): Promise<string | undefined> {
  try {
    const stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink()) return undefined;
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  }
}

export async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
    throw error;
  }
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

function installedVersion(manifest: string | undefined): unknown {
  if (!manifest) return undefined;
  try {
    const data: unknown = JSON.parse(manifest);
    if (typeof data === 'object' && data !== null && 'version' in data) return data.version;
  } catch {
    return undefined;
  }
  return undefined;
}

function detectionFailure(
  code: string,
  message: string,
): { matched: false; diagnostics: WebDiscoveryDiagnostic[] } {
  return { matched: false, diagnostics: [{ code, message, source: 'package.json' }] };
}

export async function detectVersion(
  context: WebDiscoveryContext,
  packageName: string,
  supported: string,
): Promise<{ matched: boolean; diagnostics: WebDiscoveryDiagnostic[] }> {
  context.signal.throwIfAborted();
  const manifest = await readOptional(join(context.cwd, 'package.json'));
  if (!manifest) return { matched: false, diagnostics: [] };
  let declared: unknown;
  try {
    declared = declaredDependency(manifest, packageName);
  } catch {
    return detectionFailure('INVALID_MANIFEST', 'Cannot read the project package manifest');
  }
  if (declared === undefined) return { matched: false, diagnostics: [] };
  const installed = await readOptional(
    join(context.cwd, 'node_modules', packageName, 'package.json'),
  );
  const version = installedVersion(installed);
  if (version !== supported)
    return detectionFailure(
      'UNSUPPORTED_VERSION',
      `${packageName} requires verified version ${supported}; installed version is ${typeof version === 'string' ? version : 'unknown'}`,
    );
  return { matched: true, diagnostics: [] };
}
