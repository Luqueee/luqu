import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';

const bin = resolve(import.meta.dirname, '../../dist/commands/bin.js');
let dir = '';
beforeAll(() => void (dir = mkdtempSync(join(tmpdir(), 'luqu-bin-'))));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (...args: string[]) =>
  spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: 'utf8' });

it('prints an error as one message on standard error, as plain text without a terminal', () => {
  const result = run('introspect', 'db');
  expect(result.status).toBe(1);
  expect(result.stdout).toBe('');
  expect(result.stderr).toMatch(/^\[error\] [\s\S]*luqu\.config\.ts/);
  expect(result.stderr).not.toContain('\u001B[');
  expect(result.stderr).not.toMatch(/\n\s+at /);
});

it('adds the stack with --verbose, in any position', () => {
  const result = run('introspect', 'db', '--verbose');
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/\n\s+at /);
  expect(run('--verbose', 'introspect', 'db').stderr).toMatch(/\n\s+at /);
});

it('still rejects a wrong command with the usage, which mentions --verbose', () => {
  const result = run('bogus');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Usage: luqu [--verbose]');
});

it('takes no arguments for clean', () => {
  const result = run('clean', 'extra');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Usage: luqu [--verbose]');
});
