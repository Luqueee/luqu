import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { fastifySourceAdapter, fastifySourceImporter } from '../../../../../src/sources/ts';

it('decodes, fingerprints and discovers declared operations', async () => {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-fastify-'));
  const context = { cwd: process.cwd(), signal: new AbortController().signal };
  const options = { root, entry: 'app.mjs', operations: [{ id: 'resource', path: '/x' }] };
  const input = { kind: 'fastify', ...options };
  try {
    writeFileSync(
      join(root, 'app.mjs'),
      `import fastify from 'fastify'; const app = fastify(); app.post('/x', { schema: { response: { 201: { type: 'string' } } } }, () => {});`,
    );
    await expect(fastifySourceAdapter.discover(input, context)).resolves.toEqual(
      await fastifySourceImporter.load(options),
    );
    expect(() => fastifySourceAdapter.discover({ ...input, extra: true }, context)).toThrow();
    const fingerprint = await fastifySourceAdapter.fingerprint(input, context);
    expect(fingerprint).toBeDefined();
    expect(
      await fastifySourceAdapter.fingerprint(
        { ...input, operations: [{ ...options.operations[0], method: 'GET' }] },
        context,
      ),
    ).not.toBe(fingerprint);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
