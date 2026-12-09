import { describe, expect, it } from 'vitest';
import { resolveWebDiscovery } from '@luqu/discovery';
import { observeWebAdapter } from '../../src';
import { memoryDriver } from '../driver/memory';

const context = () => ({ cwd: '.', signal: new AbortController().signal, levelCap: 'N0' as const });

function pagesDriver(
  facts: (url: string) => {
    elements: { role: string; name: string }[];
    links: string[];
  },
) {
  const memory = memoryDriver();
  const visited: string[] = [];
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
                goto: async (url: string, options?: { readonly signal?: AbortSignal }) => {
                  visited.push(url);
                  await page.goto(url, options);
                },
                enumerate: async () => ({
                  ...facts(page.url()),
                  elementsTruncated: false,
                  linksTruncated: false,
                }),
              };
            },
          };
        },
      };
    },
  };
  return { driver, visited };
}

describe('live discovery traversal identity', () => {
  it('does not spend page or depth limits on self-fragments', async () => {
    const { driver, visited } = pagesDriver((url) => ({
      elements: [],
      links: new URL(url).pathname === '/start' ? ['#one', '#two', '/next#section'] : ['#leaf'],
    }));
    const result = await resolveWebDiscovery(
      [
        observeWebAdapter(driver, {
          target: 'http://example.test/start#initial',
          limits: { pages: 2, depth: 1 },
          consent: () => true,
        }),
      ],
      context(),
    );
    expect(visited).toEqual([
      'http://example.test/start#initial',
      'http://example.test/next#section',
    ]);
    expect(result.evidence.filter((fact) => fact.kind === 'page')).toHaveLength(2);
    expect(result.diagnostics.map((item) => item.code)).not.toContain('WEB-PAGE-LIMIT');
    expect(result.diagnostics.map((item) => item.code)).not.toContain('WEB-DEPTH-LIMIT');
  });

  it('keeps query variants distinct without exposing queries or creating conflicts', async () => {
    const { driver, visited } = pagesDriver((url) => {
      const variant = new URL(url).searchParams.get('secret');
      return {
        elements: variant ? [{ role: 'button', name: variant === 'one' ? 'First' : 'Second' }] : [],
        links: variant ? [] : ['/item?secret=one', '/item?secret=two'],
      };
    });
    const result = await resolveWebDiscovery(
      [
        observeWebAdapter(driver, {
          target: 'http://example.test/',
          limits: { pages: 3 },
          consent: () => true,
        }),
      ],
      context(),
    );
    expect(visited).toEqual([
      'http://example.test/',
      'http://example.test/item?secret=one',
      'http://example.test/item?secret=two',
    ]);
    const pages = result.evidence.filter((fact) => fact.kind === 'page');
    const elements = result.evidence.filter((fact) => fact.kind === 'element');
    expect(new Set(pages.map((fact) => fact.subject)).size).toBe(3);
    expect(elements.map((fact) => fact.value)).toEqual([
      { role: 'button', name: 'First' },
      { role: 'button', name: 'Second' },
    ]);
    expect(new Set(elements.map((fact) => fact.subject)).size).toBe(2);
    expect(result.conflicts).toEqual([]);
    expect(JSON.stringify(result)).not.toContain('secret');
  });
});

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
