import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inspect } from '../../src/inspect';
import { project } from './files/project';

describe('frontend evidence', () => {
  it('does not execute scripts while inspecting', async () => {
    const dir = await project({
      'package.json': JSON.stringify({ scripts: { dev: 'touch executed' } }),
    });
    await inspect(dir);
    expect(existsSync(join(dir, 'executed'))).toBe(false);
  });

  it('reports manager conflicts and independent script ports without exposing commands', async () => {
    const facts = await inspect(
      await project({
        'package.json': JSON.stringify({
          packageManager: 'pnpm@9.0.0',
          scripts: {
            dev: 'vite --port 5173',
            start: 'node server.js --port $PORT',
            'dev:secret': 'TOKEN=private-value vite',
          },
        }),
        'package-lock.json': '{}',
        'pnpm-lock.yaml': '',
        'yarn.lock': '',
        'bun.lock': '',
      }),
    );
    expect(facts.frontend.managers).toEqual([
      { name: 'pnpm', source: 'package.json' },
      { name: 'npm', source: 'package-lock.json' },
      { name: 'pnpm', source: 'pnpm-lock.yaml' },
      { name: 'bun', source: 'bun.lock' },
      { name: 'yarn', source: 'yarn.lock' },
    ]);
    expect(facts.frontend.scripts).toEqual([
      { name: 'dev', source: 'package.json#scripts.dev', fixedPort: 5173 },
      { name: 'start', source: 'package.json#scripts.start' },
      { name: 'dev:secret', source: 'package.json#scripts.dev:secret' },
    ]);
    expect(facts.frontend.diagnostics.map((item) => item.code)).toEqual([
      'FRONTEND_MANAGER_CONFLICT',
      'FRONTEND_SCRIPT_PORT_UNKNOWN',
    ]);
    expect(facts.frontend.diagnostics[1]?.source).toBe('package.json#scripts.start');
    expect(JSON.stringify(facts)).not.toContain('private-value');
  });

  it('reports absent or unsupported manager evidence without selecting a manager', async () => {
    const absent = await inspect(await project({ 'package.json': '{}' }));
    expect(absent.frontend.managers).toEqual([]);
    expect(absent.frontend.diagnostics[0]?.code).toBe('FRONTEND_MANAGER_UNKNOWN');
    const invalid = await inspect(
      await project({ 'package.json': '{"packageManager":"other@1"}', 'bun.lockb': '' }),
    );
    expect(invalid.frontend.managers).toEqual([{ name: 'bun', source: 'bun.lockb' }]);
    expect(invalid.frontend.diagnostics[0]?.code).toBe('FRONTEND_MANAGER_UNKNOWN');
  });

  it('does not claim ambiguous, invalid, or unrelated port arguments as fixed', async () => {
    const facts = await inspect(
      await project({
        'package.json': JSON.stringify({
          scripts: {
            dev: 'vite --port 70000',
            start: 'vite --port 3000 && other',
            serve: 'echo --port 1234',
            server: 'vite --port',
          },
        }),
        'npm-shrinkwrap.json': '{}',
      }),
    );
    expect(facts.frontend.scripts.every((script) => script.fixedPort === undefined)).toBe(true);
    expect(
      facts.frontend.diagnostics.filter((item) => item.code === 'FRONTEND_SCRIPT_PORT_UNKNOWN'),
    ).toHaveLength(4);
    expect(facts.frontend.managers).toEqual([{ name: 'npm', source: 'npm-shrinkwrap.json' }]);
  });
});
