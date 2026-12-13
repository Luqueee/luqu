import { describe, expect, it, vi } from 'vitest';
import type { WebDiscoveryAdapter, WebEvidence } from '../../../../src/sources/core/adapter';
import { resolveWebDiscovery } from '../../../../src/sources/core/adapter';

const options = { cwd: '/project', signal: new AbortController().signal, levelCap: 'N1' } as const;
const route = (value: string, source: string): WebEvidence => ({
  kind: 'route',
  subject: 'users',
  value: { pattern: value, parameters: ['id'] },
  provenance: { kind: 'static', source },
});
function adapter(id: string, overrides: Partial<WebDiscoveryAdapter> = {}): WebDiscoveryAdapter {
  return {
    id,
    level: 'N1',
    detect: async () => ({ matched: true, diagnostics: [] }),
    discover: async () => ({ evidence: [], diagnostics: [] }),
    fingerprint: async () => 'digest',
    ...overrides,
  };
}

describe('resolveWebDiscovery', () => {
  it('does not even detect capabilities above the level cap', async () => {
    const detect = vi.fn(async () => ({ matched: true, diagnostics: [] }));
    const live = adapter('browser', {
      level: 'N0',
      fingerprint: vi.fn(async () => {
        throw new Error('live results are not cacheable');
      }),
      discover: async () => ({
        evidence: [
          {
            kind: 'route',
            subject: 'home',
            value: '/',
            provenance: { kind: 'observed', source: 'browser' },
          },
        ],
        diagnostics: [],
      }),
    });
    const result = await resolveWebDiscovery([adapter('static', { detect }), live], {
      ...options,
      levelCap: 'N0',
    });
    expect(detect).not.toHaveBeenCalled();
    expect(live.fingerprint).not.toHaveBeenCalled();
    expect(result.level).toBe('N0');
    expect(result.evidence[0]?.provenance.kind).toBe('observed');
    expect(result.fingerprints).toEqual([]);
  });

  it('preserves detection diagnostics without executing a non-matching adapter', async () => {
    const discover = vi.fn(async () => ({ evidence: [], diagnostics: [] }));
    const fingerprint = vi.fn(async () => 'digest');
    const result = await resolveWebDiscovery(
      [
        adapter('unknown', {
          detect: async () => ({
            matched: false,
            diagnostics: [{ code: 'UNSUPPORTED', message: 'Unknown version' }],
          }),
          discover,
          fingerprint,
        }),
      ],
      options,
    );
    expect(discover).not.toHaveBeenCalled();
    expect(fingerprint).not.toHaveBeenCalled();
    expect(result.level).toBeUndefined();
    expect(result.diagnostics).toEqual([{ code: 'UNSUPPORTED', message: 'Unknown version' }]);
  });

  it('retains contradictory evidence and reports its provenance', async () => {
    const one = route('/users/:id', 'app/a');
    const two = route('/members/:id', 'app/b');
    const results = await resolveWebDiscovery(
      [
        adapter('a', {
          discover: async () => ({
            evidence: [one],
            diagnostics: [{ code: 'DYNAMIC', message: 'Dynamic route' }],
          }),
        }),
        adapter('b', { discover: async () => ({ evidence: [two], diagnostics: [] }) }),
      ],
      options,
    );
    expect(results.level).toBe('N1');
    expect(results.evidence).toEqual([one, two]);
    expect(results.conflicts).toEqual([{ kind: 'route', subject: 'users', evidence: [one, two] }]);
    expect(results.diagnostics).toEqual([{ code: 'DYNAMIC', message: 'Dynamic route' }]);
    expect(results.fingerprints).toEqual([
      { adapter: 'a', fingerprint: 'digest' },
      { adapter: 'b', fingerprint: 'digest' },
    ]);
  });

  it('compares JSON object values independently of property order', async () => {
    const a = route('/users/:id', 'a');
    const b = { ...route('/users/:id', 'b'), value: { parameters: ['id'], pattern: '/users/:id' } };
    const result = await resolveWebDiscovery(
      [adapter('a', { discover: async () => ({ evidence: [a, b], diagnostics: [] }) })],
      options,
    );
    expect(result.conflicts).toEqual([]);
  });
});

describe('resolveWebDiscovery safety', () => {
  it('disables the static fingerprint when inputs change during discovery', async () => {
    const fingerprint = vi.fn().mockResolvedValueOnce('before').mockResolvedValueOnce('after');
    const result = await resolveWebDiscovery([adapter('changing', { fingerprint })], options);
    expect(result.fingerprints).toEqual([{ adapter: 'changing', fingerprint: undefined }]);
  });

  it('rejects duplicate adapter identities and incorrect evidence provenance', async () => {
    await expect(resolveWebDiscovery([adapter('same'), adapter('same')], options)).rejects.toThrow(
      'Duplicate',
    );
    const wrong = {
      ...route('/', 'source'),
      provenance: { kind: 'observed' as const, source: 'source' },
    };
    await expect(
      resolveWebDiscovery(
        [adapter('static', { discover: async () => ({ evidence: [wrong], diagnostics: [] }) })],
        options,
      ),
    ).rejects.toThrow('provenance');
  });

  it('stops after cancellation before discovering a matched adapter', async () => {
    const controller = new AbortController();
    const discover = vi.fn(async () => ({ evidence: [], diagnostics: [] }));
    const selected = adapter('cancelled', {
      detect: async () => {
        controller.abort(new Error('cancelled'));
        return { matched: true, diagnostics: [] };
      },
      discover,
    });
    await expect(
      resolveWebDiscovery([selected], { ...options, signal: controller.signal }),
    ).rejects.toThrow('cancelled');
    expect(discover).not.toHaveBeenCalled();
  });
});
