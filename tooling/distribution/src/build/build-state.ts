import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import type { DistributionPackage } from '../workspaces';

function files(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)))
    .toSorted();
}

function digest(root: string, paths: readonly string[], identity = ''): string {
  const hash = createHash('sha256').update(identity);
  for (const path of paths) {
    const bytes = readFileSync(join(root, path));
    hash.update(`${path}\0${bytes.length}\0`).update(bytes);
  }
  return hash.digest('hex');
}

function outputs(root: string, packages: readonly DistributionPackage[]): string[][] {
  return packages.map((item) => files(join(root, item.path, 'dist')));
}

function configuration(root: string, packages: readonly DistributionPackage[]): string {
  const tooling = ['tooling/distribution/src/build', 'tooling/distribution/src/workspaces'];
  return digest(
    root,
    [
      'bun.lock',
      'patches/@grpc%2Fgrpc-js@1.14.3.patch',
      'package.json',
      'tsconfig.base.json',
      'tooling/policies/registry.json',
      ...tooling.flatMap((dir) => files(join(root, dir)).map((file) => join(dir, file))),
      ...packages.flatMap(({ path }) => [join(path, 'package.json'), join(path, 'tsconfig.json')]),
    ],
    `${process.versions.bun}\0${ts.version}`,
  );
}

/** Keeps TypeScript's own incremental state, and tracks which packages need a fresh JS bundle. */
export function buildState(root: string, packages: readonly DistributionPackage[], clean: boolean) {
  const stamp = join(root, '.tinfra-build.tsbuildinfo');
  const previous = existsSync(stamp) ? readFileSync(stamp, 'utf8').split('\n') : [];
  const tree = packages.map(({ path }) => files(join(root, path, 'src')));
  const config = configuration(root, packages);
  const shape = (dist: string[][]) => JSON.stringify([config, tree, dist]);
  const hashes = packages.map(({ path }, index) =>
    digest(join(root, path, 'src'), tree[index] ?? []),
  );
  const rebuild = clean || previous[0] !== shape(outputs(root, packages));
  // Invalidate before changing artifacts: an interrupted build must not leave a valid stamp.
  rmSync(stamp, { force: true });
  return {
    rebuild,
    bundle: (index: number) => rebuild || hashes[index] !== previous[index + 1],
    finish: () => writeFileSync(stamp, [shape(outputs(root, packages)), ...hashes].join('\n')),
  };
}
