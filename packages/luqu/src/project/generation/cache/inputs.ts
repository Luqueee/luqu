import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PortableHttpContract } from '../../../protocols/contracts/http';
import type { SourceAdapter, SourceContext } from '../../../sources/core';

export const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const missing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

async function tree(path: string): Promise<string> {
  const stat = await lstat(path);
  if (stat.isSymbolicLink()) throw new Error('Symbolic link in cache input');
  if (stat.isFile()) return digest(await readFile(path));
  if (!stat.isDirectory()) throw new Error('Unsupported cache input');
  const hashes: string[] = [];
  for (const name of (await readdir(path)).toSorted())
    hashes.push(`${JSON.stringify(name)}:${await tree(join(path, name))}`);
  return digest(hashes.join('\n'));
}

export async function sourceKey(
  adapter: SourceAdapter<PortableHttpContract>,
  source: unknown,
  context: SourceContext,
): Promise<string | undefined> {
  const fingerprint = await adapter.fingerprint(source, context);
  if (fingerprint === undefined) return undefined;
  try {
    const generatorCode = await tree(dirname(fileURLToPath(import.meta.resolve('luqu/artifacts'))));
    return digest(
      JSON.stringify({
        format: 3,
        kind: adapter.kind,
        version: adapter.version,
        generatorCode,
        fingerprint,
      }),
    );
  } catch {
    return undefined;
  }
}
