import { Effect } from 'effect';
import { expect, it } from 'vitest';
import { chromium } from 'playwright-core';
import { semanticSession } from '../../src/engines/shared/chromium-semantic';
import { semanticFacts, StaleSemanticNode } from '../../src/driver';
import type { SemanticSource } from '../../src/driver';

it.each(['DOM.describeNode', 'Accessibility.getPartialAXTree'])(
  'restarts after Chromium reports a stale node in %s',
  async (method) => {
    const browser = await chromium.launch({ headless: true, chromiumSandbox: true });
    try {
      const page = await browser.newPage();
      await page.setContent(
        '<button>Unique</button><button>Duplicate</button><button>Duplicate</button>',
      );
      const session = await page.context().newCDPSession(page);
      let injected = false;
      session.send = new Proxy(session.send.bind(session), {
        apply(target, receiver, args: unknown[]) {
          if (!injected && args[0] === method) {
            injected = true;
            return Promise.reject(
              new Error(`Protocol error (${method}): Could not find node with given id`),
            );
          }
          const result: unknown = Reflect.apply(target, receiver, args);
          return result;
        },
      });
      try {
        const result = await Effect.runPromise(
          semanticFacts(semanticSession(session, 20), 20, ({ role, name }) =>
            role === 'button'
              ? page.getByRole('button', { name, exact: true }).count()
              : Promise.resolve(0),
          ),
        );
        expect(injected).toBe(true);
        expect(result.elements).toContainEqual({ role: 'button', name: 'Unique' });
        expect(result.elements).not.toContainEqual({ role: 'button', name: 'Duplicate' });
        expect('ambiguous' in result && result.ambiguous).toBe(true);
      } finally {
        await session.detach();
      }
    } finally {
      await browser.close();
    }
  },
  30_000,
);
it('restarts a stale scan without retaining partial facts or weakening uniqueness', async () => {
  let opens = 0;

  let closes = 0;
  const source: SemanticSource = {
    open: async () => {
      opens += 1;
      const attempt = opens;
      return {
        length: 2,
        read: async (index) => {
          if (attempt === 1 && index === 1) throw new StaleSemanticNode();
          return [{ role: 'button', name: attempt === 1 ? 'Stale' : 'Duplicate' }];
        },
        close: async () => {
          closes += 1;
        },
      };
    },
  };
  const result = await Effect.runPromise(semanticFacts(source, 10, async () => 2));
  expect(result.elements).toEqual([]);
  expect('ambiguous' in result && result.ambiguous).toBe(true);
  expect(opens).toBe(2);
  expect(closes).toBe(2);
});

it('fails closed after a second stale scan and never retries other failures', async () => {
  for (const [failure, expectedOpens] of [
    [new StaleSemanticNode(), 2],
    [new Error('other'), 1],
  ] as const) {
    let opens = 0;
    let closes = 0;
    const source: SemanticSource = {
      open: async () => {
        opens += 1;
        return {
          length: 1,
          read: async () => {
            throw failure;
          },
          close: async () => {
            closes += 1;
          },
        };
      },
    };
    await expect(Effect.runPromise(semanticFacts(source, 10, async () => 1))).rejects.toThrow();
    expect(opens).toBe(expectedOpens);
    expect(closes).toBe(expectedOpens);
  }
});
