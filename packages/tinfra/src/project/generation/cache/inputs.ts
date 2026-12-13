import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { treeDigest } from '../../../sources/core';
import { fileURLToPath } from 'node:url';
import type { PortableHttpContract } from '../../../protocols/contracts/http';
import type { SourceAdapter, SourceContext } from '../../../sources/core';

export const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export const missing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

export async function sourceKey(
  adapter: SourceAdapter<PortableHttpContract>,
  source: unknown,
  context: SourceContext,
): Promise<string | undefined> {
  const fingerprint = await adapter.fingerprint(source, context);
  if (fingerprint === undefined) return undefined;
  try {
    const generatorCode = await treeDigest(dirname(fileURLToPath(import.meta.resolve('tinfra'))), {
      sourceFilter: /\.[cm]?js$/,
    });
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
