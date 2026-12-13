import { Effect } from 'effect';
import { expect, it } from 'vitest';
import { semanticFacts, StaleSemanticNode } from '../../../../../src/protocols/clients/web/driver';
import type { SemanticSource } from '../../../../../src/protocols/clients/web/driver';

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
