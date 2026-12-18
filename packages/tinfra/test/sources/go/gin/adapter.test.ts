import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { ginSourceAdapter, ginSourceImporter } from '../../../../src/sources/go';

const context = { cwd: process.cwd(), signal: new AbortController().signal };
const operations = [{ id: 'list', path: '/list' }];

it('rejects invalid and excess options before discovery or fingerprinting', () => {
  const source = { kind: 'gin', root: '.', operations };
  expect(() => ginSourceAdapter.discover({ ...source, extra: true }, context)).toThrow();
  expect(() =>
    ginSourceAdapter.fingerprint({ ...source, operations: [{ id: 1, path: '/' }] }, context),
  ).toThrow();
});

it('discovers the same contract as the importer', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'tinfra-gin-analyzer-'));
  try {
    const analyzer = join(directory, 'analyzer');
    const helper = fileURLToPath(new URL('../../../../analyzer/', import.meta.url));
    const root = join(directory, 'app');
    cpSync(join(helper, 'test/gin/testdata/gin'), join(root, 'gin'), { recursive: true });
    writeFileSync(
      join(root, 'go.mod'),
      'module example.test/app\n\ngo 1.25\n\nrequire github.com/gin-gonic/gin v0.0.0\nreplace github.com/gin-gonic/gin => ./gin\n',
    );
    writeFileSync(
      join(root, 'main.go'),
      `package main

import "github.com/gin-gonic/gin"

func main() {
	r := gin.New()
	r.GET("/list", func(c *gin.Context) { c.JSON(200, gin.H{"ok": true}) })
}
`,
    );
    execFileSync('go', ['build', '-mod=readonly', '-o', analyzer, './cmd/tinfra-go-discovery'], {
      cwd: helper,
    });
    const selected = [{ id: 'list', method: 'GET' as const, path: '/list' }];
    const source = { kind: 'gin', root, analyzer, operations: selected };
    const contract = await ginSourceImporter.load({ root, analyzer, operations: selected });
    expect(await ginSourceAdapter.discover(source, context)).toEqual(contract);
    expect(JSON.stringify(contract)).toContain('"/list"');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 60_000);

it('tracks relevant inputs and rejects unsafe cache inputs', async () => {
  const parent = mkdtempSync(join(tmpdir(), 'tinfra-gin-'));
  const root = join(parent, 'root');
  try {
    mkdirSync(root);
    const source = { kind: 'gin', root, analyzer: process.execPath, operations };
    writeFileSync(join(root, 'go.mod'), 'module example.com/test\n');
    writeFileSync(join(root, 'main.go'), 'package main\n');
    const first = await ginSourceAdapter.fingerprint(source, context);
    expect(first).toBeDefined();
    expect(await ginSourceAdapter.fingerprint(source, context)).toBe(first);
    expect(
      await ginSourceAdapter.fingerprint(
        { ...source, operations: [{ id: 'list', path: '/list', method: 'GET' }] },
        context,
      ),
    ).not.toBe(first);
    expect(
      await ginSourceAdapter.fingerprint(
        { ...source, operations: [{ id: 'list', path: '/list', method: 'POST' }] },
        context,
      ),
    ).toBe(first);
    writeFileSync(join(root, 'ignored.txt'), 'ignored');
    expect(await ginSourceAdapter.fingerprint(source, context)).toBe(first);
    writeFileSync(join(root, 'main.go'), 'package other\n');
    expect(await ginSourceAdapter.fingerprint(source, context)).not.toBe(first);
    writeFileSync(join(root, 'main.go'), '//go:embed data\n');
    expect(await ginSourceAdapter.fingerprint(source, context)).toBeUndefined();
    writeFileSync(join(root, 'main.go'), 'package main\n');
    writeFileSync(join(root, 'go.mod'), 'module example.com/test\nreplace x => ../x\n');
    expect(await ginSourceAdapter.fingerprint(source, context)).toBeUndefined();
    symlinkSync(root, join(parent, 'link'));
    expect(
      await ginSourceAdapter.fingerprint({ ...source, root: join(parent, 'link') }, context),
    ).toBeUndefined();
    expect(
      await ginSourceAdapter.fingerprint({ ...source, analyzer: join(parent, 'missing') }, context),
    ).toBeUndefined();
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}, 60_000);

it('passes method triples including the default to the analyzer', async () => {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-gin-wire-'));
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
    await ginSourceAdapter.discover(
      {
        kind: 'gin',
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
      'gin',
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
      ginSourceAdapter.discover({ kind: 'gin', ...source, operations: selections }, context),
    ).rejects.toThrow();
  }
});
