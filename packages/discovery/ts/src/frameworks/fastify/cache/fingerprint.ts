import { realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, treeDigest } from '@luqu/discovery';
import type { FastifySourceOptions } from '../model';

function inspectSource(_name: string, text: string): void {
  if (
    /\\(?:x[0-9a-f]{2}|u[0-9a-f]{4})/i.test(text) ||
    /(?:^|[/\\])\.(?:luqu|git)(?:[/\\]|['"])/.test(text)
  )
    throw new Error('Unsupported source input');
}
export async function fastifyFingerprint(
  input: FastifySourceOptions,
  cwd: string,
): Promise<string | undefined> {
  try {
    const root = resolve(cwd, input.root);
    if ((await realpath(root)) !== root) return undefined;
    const adapterPath = fileURLToPath(import.meta.resolve('@luqu/discovery-ts'));
    return sha256(
      JSON.stringify({
        root,
        entry: input.entry,
        operations: input.operations,
        source: await treeDigest(root, { sourceFilter: /\.(?:[cm]?[jt]sx?|json)$/, inspectSource }),
        adapterCode: await treeDigest(dirname(adapterPath)),
        typescript: await treeDigest(createRequire(adapterPath).resolve('typescript')),
      }),
    );
  } catch {
    return undefined;
  }
}
