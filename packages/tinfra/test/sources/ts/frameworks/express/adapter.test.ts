import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { expressSourceAdapter, expressSourceImporter } from '../../../../../src/sources/ts';

const context = { cwd: process.cwd(), signal: new AbortController().signal };
const operation = { id: 'validateEmail', path: '/api/users/validate' };

it('validates options and discovers the same contract as the importer', async () => {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-express-'));
  try {
    for (const file of ['app.mjs', 'users.mjs', 'validate-email.mjs'])
      copyFileSync(
        fileURLToPath(new URL(`../../fixtures/express/${file}.txt`, import.meta.url)),
        join(root, file),
      );
    const source = { kind: 'express', root, entry: 'app.mjs', operation };
    await expect(expressSourceAdapter.discover(source, context)).resolves.toEqual(
      await expressSourceImporter.load({ root, entry: source.entry, operation }),
    );
    expect(() => expressSourceAdapter.discover({ ...source, extra: true }, context)).toThrow();
    expect(() =>
      expressSourceAdapter.fingerprint({ ...source, operation: { id: 1 } }, context),
    ).toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('fingerprints relevant files and refuses unsafe roots and inputs', async () => {
  const parent = mkdtempSync(join(tmpdir(), 'tinfra-express-'));
  const root = join(parent, 'root');
  try {
    mkdirSync(root);
    const source = { kind: 'express', root, entry: 'app.js', operation };
    writeFileSync(join(root, 'app.js'), 'const x = 1;');
    const first = await expressSourceAdapter.fingerprint(source, context);
    expect(first).toBeDefined();
    expect(await expressSourceAdapter.fingerprint(source, context)).toBe(first);
    writeFileSync(join(root, 'ignored.txt'), 'ignored');
    expect(await expressSourceAdapter.fingerprint(source, context)).toBe(first);
    writeFileSync(join(root, 'app.js'), 'const x = 2;');
    expect(await expressSourceAdapter.fingerprint(source, context)).not.toBe(first);
    writeFileSync(join(root, 'app.js'), 'const x = "\\x41";');
    expect(await expressSourceAdapter.fingerprint(source, context)).toBeUndefined();
    symlinkSync(root, join(parent, 'link'));
    expect(
      await expressSourceAdapter.fingerprint({ ...source, root: join(parent, 'link') }, context),
    ).toBeUndefined();
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});
