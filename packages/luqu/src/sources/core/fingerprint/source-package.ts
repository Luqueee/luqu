import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, treeDigest } from './tree';

/** Hash the complete emitted graph, plus live TypeScript when running from source. */
export async function sourcePackageIdentity(): Promise<{
  readonly entry: string;
  readonly code: string;
}> {
  const entry = fileURLToPath(import.meta.resolve('luqu/sources'));
  const emitted = await treeDigest(dirname(dirname(entry)), { sourceFilter: /\.[cm]?js$/ });
  const current = fileURLToPath(import.meta.url);
  if (!current.endsWith('.ts')) return { entry, code: emitted };
  const source = await treeDigest(resolve(dirname(current), '../../..'), {
    sourceFilter: /\.[cm]?[jt]sx?$/,
  });
  return { entry, code: sha256(`${emitted}\n${source}`) };
}
