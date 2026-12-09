import { describe, expect, it } from 'vitest';
import { resolveWebDiscovery } from '@luqu/discovery';
import { observeWebAdapter } from '../../src';
import { memoryDriver } from '../driver/memory';

const context = () => ({ cwd: '.', signal: new AbortController().signal, levelCap: 'N0' as const });

describe('live discovery consent', () => {
  it('discloses risks and bounds before consent and never launches when denied', async () => {
    const memory = memoryDriver();
    let notice = '';
    const adapter = observeWebAdapter(memory.driver, {
      target: 'http://example.test/',
      consent: (value) => {
        notice = JSON.stringify(value);
        return false;
      },
    });
    const result = await resolveWebDiscovery([adapter], context());
    expect(notice).toContain('third-party');
    expect(notice).toContain('30000');
    expect(memory.open()).toBe(0);
    expect(result.level).toBeUndefined();
    expect(result.diagnostics.map((item) => item.code)).toContain('WEB-CONSENT-DENIED');
  });

  it('releases owned resources and reports observation as evidence', async () => {
    const memory = memoryDriver();
    const adapter = observeWebAdapter(memory.driver, {
      target: 'http://example.test/',
      consent: () => true,
    });
    const result = await resolveWebDiscovery([adapter], context());
    expect(result.evidence[0]?.provenance.kind).toBe('observed');
    expect(memory.open()).toBe(0);
    expect(memory.closedContexts()).toBe(1);
    expect(result.diagnostics.map((item) => item.code)).toContain('WEB-OBSERVATION-NOTICE');
  });

  it('rejects invalid limits and bypassing consent', async () => {
    const memory = memoryDriver();
    expect(() =>
      observeWebAdapter(memory.driver, {
        target: 'http://example.test/',
        limits: { pages: 0 },
        consent: () => true,
      }),
    ).toThrow();
    const adapter = observeWebAdapter(memory.driver, {
      target: 'http://example.test/',
      consent: () => true,
    });
    await expect(adapter.discover(context())).rejects.toThrow();
    expect(memory.open()).toBe(0);
  });
  it('times out a pending navigation and releases both browser and context', async () => {
    const memory = memoryDriver();
    const driver = {
      ...memory.driver,
      launch: async (...args: Parameters<typeof memory.driver.launch>) => {
        const browser = await memory.driver.launch(...args);
        return {
          ...browser,
          newContext: async () => {
            const opened = await browser.newContext();
            return {
              ...opened,
              newPage: async () => {
                const page = await opened.newPage();
                return {
                  ...page,
                  goto: (_url: string, options?: { readonly signal?: AbortSignal }) => {
                    const signal = options?.signal;
                    return new Promise<void>((_resolve, reject) => {
                      if (signal?.aborted) reject(signal.reason);
                      else
                        signal?.addEventListener('abort', () => reject(signal.reason), {
                          once: true,
                        });
                    });
                  },
                };
              },
            };
          },
        };
      },
    };
    const adapter = observeWebAdapter(driver, {
      target: 'http://example.test/',
      limits: { timeMs: 100 },
      consent: () => true,
    });
    const result = await resolveWebDiscovery([adapter], context());
    expect(result.diagnostics.map((item) => item.code)).toContain('WEB-TIME-LIMIT');
    expect(memory.open()).toBe(0);
    expect(memory.closedContexts()).toBe(1);
  });
});
