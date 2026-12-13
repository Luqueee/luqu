import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';

export function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

export async function treeDigest(
  path: string,
  options?: {
    readonly sourceFilter?: RegExp;
    readonly inspectSource?: (name: string, text: string) => void;
  },
): Promise<string> {
  const stat = await lstat(path);
  if (stat.isSymbolicLink()) throw new Error('Symbolic link in cache input');
  if (stat.isFile()) {
    const data = await readFile(path);
    if (options?.sourceFilter) {
      options.inspectSource?.(basename(path), data.toString('utf8'));
    }
    return sha256(data);
  }
  if (!stat.isDirectory()) throw new Error('Unsupported cache input');
  const hashes: string[] = [];
  for (const name of (await readdir(path)).toSorted()) {
    const hash = await childDigest(path, name, options);
    if (hash !== undefined) hashes.push(hash);
  }
  return sha256(hashes.join('\n'));
}

async function childDigest(
  path: string,
  name: string,
  options?: {
    readonly sourceFilter?: RegExp;
    readonly inspectSource?: (name: string, text: string) => void;
  },
): Promise<string | undefined> {
  if (options?.sourceFilter && ['.git', '.tinfra', 'node_modules'].includes(name)) return undefined;
  const child = join(path, name);
  const childStat = await lstat(child);
  if (childStat.isSymbolicLink()) throw new Error('Symbolic link in cache input');
  if (options?.sourceFilter && childStat.isFile() && !options.sourceFilter.test(name))
    return undefined;
  return `${JSON.stringify(name)}:${await treeDigest(child, options)}`;
}
