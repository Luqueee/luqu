import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { fiberSourceAdapter, fiberSourceImporter } from '../../../../src/sources/go';

const context = { cwd: process.cwd(), signal: new AbortController().signal };
const operations = [{ id: 'list', path: '/list' }];

it('rejects invalid and excess options before discovery or fingerprinting', () => {
  const source = { kind: 'fiber', root: '.', operations };
  expect(() => fiberSourceAdapter.discover({ ...source, extra: true }, context)).toThrow();
  expect(() =>
    fiberSourceAdapter.fingerprint({ ...source, operations: [{ id: 1, path: '/' }] }, context),
  ).toThrow();
});

it('discovers the same contract as the importer', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tinfra-fiber-analyzer-'));
  try {
    const analyzer = join(directory, 'analyzer');
    const helper = fileURLToPath(new URL('../../../../analyzer/', import.meta.url));
    const root = fileURLToPath(
      new URL('../../../../../../tests/generation/fiber/shared-request/app/', import.meta.url),
    );
    execFileSync('go', ['build', '-mod=readonly', '-o', analyzer, './cmd/tinfra-go-discovery'], {
      cwd: helper,
    });
    const selected = [{ id: 'strict', path: '/api/strict' }];
    const source = { kind: 'fiber', root, analyzer, operations: selected };
    expect(await fiberSourceAdapter.discover(source, context)).toEqual(
      await fiberSourceImporter.load({ root, analyzer, operations: selected }),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 60_000);

it('tracks relevant inputs and rejects unsafe cache inputs', async () => {
  const parent = mkdtempSync(join(tmpdir(), 'tinfra-fiber-'));
  const root = join(parent, 'root');
  try {
    mkdirSync(root);
    const source = { kind: 'fiber', root, analyzer: process.execPath, operations };
    writeFileSync(join(root, 'go.mod'), 'module example.com/test\n');
    writeFileSync(join(root, 'main.go'), 'package main\n');
    const first = await fiberSourceAdapter.fingerprint(source, context);
    expect(first).toBeDefined();
    expect(await fiberSourceAdapter.fingerprint(source, context)).toBe(first);
    expect(
      await fiberSourceAdapter.fingerprint(
        { ...source, operations: [{ id: 'list', path: '/list', method: 'GET' }] },
        context,
      ),
    ).not.toBe(first);
    expect(
      await fiberSourceAdapter.fingerprint(
        { ...source, operations: [{ id: 'list', path: '/list', method: 'POST' }] },
        context,
      ),
    ).toBe(first);
    writeFileSync(join(root, 'ignored.txt'), 'ignored');
    expect(await fiberSourceAdapter.fingerprint(source, context)).toBe(first);
    writeFileSync(join(root, 'main.go'), 'package other\n');
    expect(await fiberSourceAdapter.fingerprint(source, context)).not.toBe(first);
    writeFileSync(join(root, 'main.go'), '//go:embed data\n');
    expect(await fiberSourceAdapter.fingerprint(source, context)).toBeUndefined();
    writeFileSync(join(root, 'main.go'), 'package main\n');
    writeFileSync(join(root, 'go.mod'), 'module example.com/test\nreplace x => ../x\n');
    expect(await fiberSourceAdapter.fingerprint(source, context)).toBeUndefined();
    symlinkSync(root, join(parent, 'link'));
    expect(
      await fiberSourceAdapter.fingerprint({ ...source, root: join(parent, 'link') }, context),
    ).toBeUndefined();
    expect(
      await fiberSourceAdapter.fingerprint(
        { ...source, analyzer: join(parent, 'missing') },
        context,
      ),
    ).toBeUndefined();
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
});

it('passes method triples including the default to the analyzer', async () => {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-fiber-wire-'));
  try {
    const analyzer = join(root, 'analyzer');
    const args = join(root, 'args');
    const at = { file: 'main.go', offset: 0 };
    const report = {
      version: 3,
      sources: [{ path: 'main.go', sha256: 'a'.repeat(64) }],
      operations: [
        {
          id: 'read',
          method: 'GET',
          path: '/users/:id',
          route: at,
          params: [{ name: 'id', at }],
          responses: [{ status: 200, at, schema: { type: 'string' } }],
        },
        {
          id: 'create',
          method: 'POST',
          path: '/users',
          route: at,
          body: { at, schema: { type: 'object' } },
          responses: [{ status: 200, at, schema: { type: 'string' } }],
        },
      ],
    };
    writeFileSync(
      analyzer,
      `#!/bin/sh\nprintf '%s\\n' "$@" > '${args}'\nprintf '%s' '${JSON.stringify(report)}'\n`,
      { mode: 0o755 },
    );
    await fiberSourceAdapter.discover(
      {
        kind: 'fiber',
        root,
        analyzer,
        operations: [
          { id: 'read', method: 'GET', path: '/users/:id' },
          { id: 'create', path: '/users' },
        ],
      },
      context,
    );
    expect(execFileSync('cat', [args], { encoding: 'utf8' }).trim().split('\n')).toEqual([
      'fiber',
      root,
      'read',
      'GET',
      '/users/:id',
      'create',
      'POST',
      '/users',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('rejects invalid methods and route selections', async () => {
  const source = { root: '/module', analyzer: '/analyzer' };
  for (const selections of [
    [{ id: 'a', path: '/:1bad' }],
    [{ id: 'a', path: '/:id/:id' }],
    [{ id: 'a', path: '/x', method: 'HEAD' }],
    [
      { id: 'a', path: '/x' },
      { id: 'b', path: '/x', method: 'POST' },
    ],
  ]) {
    await expect(async () =>
      fiberSourceAdapter.discover({ kind: 'fiber', ...source, operations: selections }, context),
    ).rejects.toThrow();
  }
});
