import { describe, expect, it } from 'vitest';
import { select } from '../../../../src/runtime/execution/graph';
import { handle, ref } from '../../../../src/runtime/resources';
import type { Ref, Resource } from '../../../../src/runtime/resources';

function resource(
  inputs: Record<string, string | Ref> = {},
  dependsOn?: Resource['dependsOn'],
): Resource {
  return {
    kind: 'test',
    config: {},
    inputs,
    ...(dependsOn ? { dependsOn } : {}),
    provider: {
      kind: 'test',
      ownership: 'borrowed',
      outputs: ['url'],
      async acquire() {
        throw new Error('not called');
      },
    },
  };
}

describe('select', () => {
  it('keeps the named resources and everything they reference, in declaration order', () => {
    const db = resource();
    const cache = resource();
    const api = resource({ DB: ref(handle('db'), 'url'), CACHE: ref(cache, 'url') });
    const unrelated = resource();
    const environment = { db, cache, api, unrelated };
    expect(Object.keys(select(environment, ['api']))).toEqual(['db', 'cache', 'api']);
    expect(Object.keys(select(environment, ['db']))).toEqual(['db']);
    expect(Object.keys(select(environment, []))).toEqual([]);
  });

  it('keeps what a selected resource only depends on', () => {
    const gateway = resource();
    const greeter = resource({}, [handle('gateway')]);
    const environment = { gateway, greeter, unrelated: resource() };
    expect(Object.keys(select(environment, ['greeter']))).toEqual(['gateway', 'greeter']);
  });

  it('names the referrer when a binding does not exist', () => {
    const api = resource({ DB: ref(handle('db'), 'url') });
    expect(() => select({ api }, ['api'])).toThrow('api references unknown binding db');
    expect(() => select({ api }, ['missing'])).toThrow('Unknown binding missing');
    expect(() => select({ api }, ['toString'])).toThrow('Unknown binding toString');
  });
});
