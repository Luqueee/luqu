import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DistributionPackage } from '../workspaces';
import { finishClientsBundle } from './clients-bundle';

function dependencyNames(manifest: unknown): string[] {
  if (typeof manifest !== 'object' || manifest === null) throw new Error('Invalid Tinfra manifest');
  return ['dependencies', 'peerDependencies'].flatMap((key) => {
    const group: unknown = Reflect.get(manifest, key);
    if (typeof group !== 'object' || group === null) throw new Error(`Missing Tinfra ${key}`);
    return Object.keys(group);
  });
}
export function bundleLibrary(root: string, item: DistributionPackage): void {
  const dist = resolve(root, item.path, 'dist');
  const metafile = resolve(dist, 'grpc-metafile.json');
  const manifest: unknown = JSON.parse(
    readFileSync(resolve(root, item.path, 'package.json'), 'utf8'),
  );
  // Bundle only the patched grpc-js dependency tree. Never fold optional providers into entries.
  const external = dependencyNames(manifest).filter((name) => name !== '@grpc/grpc-js');
  execFileSync(
    'bun',
    [
      'build',
      ...item.entries.map((entry) => entry.source),
      '--target=node',
      '--format=esm',
      '--splitting',
      `--root=${resolve(root, item.path, 'src')}`,
      `--outdir=${dist}`,
      '--chunk-naming=chunks/[name]-[hash].[ext]',
      `--metafile=${metafile}`,
      ...external.flatMap((name) => [`--external=${name}`, `--external=${name}/*`]),
    ],
    { cwd: root, stdio: 'inherit' },
  );
  const output = readdirSync(dist, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.js'))
    .map((name) => resolve(dist, name));
  finishClientsBundle(root, output, metafile, item.path);
}
