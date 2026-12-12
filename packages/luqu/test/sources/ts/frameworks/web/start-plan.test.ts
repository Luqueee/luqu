import { describe, expect, it } from 'vitest';
import type {
  FrontendAdapter,
  FrontendEvidence,
  FrontendManager,
  WebDiscoveryAdapter,
} from '../../../../../src/sources/core';
import { nextAppRouter, reactRouterFramework } from '../../../../../src/sources/frameworks/web';

const adapters: readonly (WebDiscoveryAdapter & FrontendAdapter)[] = [
  nextAppRouter(),
  reactRouterFramework(),
];
const managers: readonly FrontendManager[] = ['npm', 'pnpm', 'bun', 'yarn'];
const scriptSource = 'package.json#scripts.dev';

function evidence(manager: FrontendManager): FrontendEvidence {
  return {
    managers: [{ name: manager, source: 'package.json' }],
    scripts: [{ name: 'dev', source: scriptSource, fixedPort: 4321 }],
    diagnostics: [],
  };
}

describe.each(adapters)('$id start plan', (adapter) => {
  it.each(managers)('plans %s with a fixed port without shell interpolation', (manager) => {
    const result = adapter.planStart({
      projectRoot: '/project',
      evidence: evidence(manager),
      manager,
      script: 'dev',
    });
    expect(result).toEqual({
      ok: true,
      plan: {
        command: [manager, 'run', 'dev'],
        cwd: '/project',
        env: {},
        port: { kind: 'fixed', value: 4321 },
        readiness: { type: 'http', path: '/' },
        diagnostics: [],
      },
    });
  });

  it('preserves a fixed port and diagnostics without overriding PORT', () => {
    const facts: FrontendEvidence = {
      ...evidence('npm'),
      scripts: [{ name: 'dev', source: scriptSource, fixedPort: 4321 }],
      diagnostics: [{ code: 'NOTICE', message: 'A limitation' }],
    };
    const result = adapter.planStart({
      projectRoot: '/project',
      evidence: facts,
      manager: 'npm',
      script: 'dev',
    });
    expect(result.ok && result.plan.port).toEqual({ kind: 'fixed', value: 4321 });
    expect(result.ok && result.plan.env).toEqual({});
    expect(result.ok && result.plan.diagnostics).toEqual(facts.diagnostics);
  });
});

describe.each(adapters)('$id fixed port evidence', (adapter) => {
  it('accepts a caller-confirmed fixed port without changing the script', () => {
    const facts: FrontendEvidence = {
      ...evidence('npm'),
      scripts: [{ name: 'dev', source: scriptSource }],
      diagnostics: [
        { code: 'FRONTEND_SCRIPT_PORT_UNKNOWN', message: 'Unknown', source: scriptSource },
      ],
    };
    const result = adapter.planStart({
      projectRoot: '/project',
      manager: 'npm',
      script: 'dev',
      fixedPort: 5173,
      evidence: facts,
    });
    expect(result).toMatchObject({
      ok: true,
      plan: { command: ['npm', 'run', 'dev'], env: {}, port: { kind: 'fixed', value: 5173 } },
    });
    expect(result.ok && result.plan.diagnostics).toEqual(facts.diagnostics);
  });

  it('rejects a caller-confirmed port that conflicts with evidence or is invalid', () => {
    const base = {
      projectRoot: '/project',
      manager: 'npm',
      script: 'dev',
      evidence: evidence('npm'),
    } as const;
    expect(adapter.planStart({ ...base, fixedPort: 5173 })).toMatchObject({
      ok: false,
      diagnostics: [{ code: 'FRONTEND_SCRIPT_PORT_CONFLICT' }],
    });
    expect(adapter.planStart({ ...base, fixedPort: 0 }).ok).toBe(false);
  });

  it('rejects missing or contradictory evidence, unsafe names and invalid ports', () => {
    const base = { projectRoot: '/project', manager: 'npm', script: 'dev' } as const;
    const facts = evidence('npm');
    expect(
      adapter.planStart({
        ...base,
        evidence: { ...facts, scripts: [{ name: 'dev', source: scriptSource }] },
      }),
    ).toMatchObject({
      ok: false,
      diagnostics: [{ code: 'FRONTEND_SCRIPT_PORT_UNPROVEN' }],
    });
    for (const invalid of [
      { ...facts, managers: [] },
      { ...facts, managers: [...facts.managers, { name: 'yarn' as const, source: 'yarn.lock' }] },
      { ...facts, scripts: [] },
      { ...facts, scripts: [...facts.scripts, { name: 'dev', source: 'other', fixedPort: 3000 }] },
      { ...facts, scripts: [{ name: 'dev', source: scriptSource, fixedPort: 65536 }] },
      {
        ...facts,
        diagnostics: [
          { code: 'FRONTEND_SCRIPT_PORT_UNKNOWN', message: 'Unknown', source: scriptSource },
        ],
      },
      { ...facts, diagnostics: [{ code: 'FRONTEND_MANAGER_CONFLICT', message: 'Conflict' }] },
    ]) {
      expect(adapter.planStart({ ...base, evidence: invalid }).ok).toBe(false);
    }
    expect(adapter.planStart({ ...base, evidence: facts, manager: 'pnpm' }).ok).toBe(false);
    expect(adapter.planStart({ ...base, evidence: facts, script: '--help' }).ok).toBe(false);
    expect(adapter.planStart({ ...base, evidence: facts, projectRoot: '' }).ok).toBe(false);
  });

  it('retains unrelated script diagnostics without blocking the selected script', () => {
    const facts = {
      ...evidence('npm'),
      diagnostics: [
        {
          code: 'FRONTEND_SCRIPT_PORT_UNKNOWN',
          message: 'Unknown',
          source: 'package.json#scripts.start',
        },
      ],
    };
    const result = adapter.planStart({
      projectRoot: '/project',
      evidence: facts,
      manager: 'npm',
      script: 'dev',
    });
    expect(result.ok && result.plan.diagnostics).toEqual(facts.diagnostics);
  });
});
