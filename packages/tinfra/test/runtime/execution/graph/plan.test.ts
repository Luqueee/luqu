import { describe, expect, it } from 'vitest';
import { CycleError, plan } from '../../../../src/runtime/execution/graph';
import { TinfraError, handle, ref } from '../../../../src/runtime/resources';
import type { Ref, Resource } from '../../../../src/runtime/resources';

function resource(inputs: Record<string, string | Ref> = {}): Resource {
  return {
    kind: 'test',
    config: {},
    inputs,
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

describe('resource graph', () => {
  it('orders dependencies and preserves declaration order within levels', () => {
    const base = resource();
    const first = resource({ url: ref(base, 'url') });
    const second = resource({ url: ref(base, 'url') });
    expect(plan({ first, base, second, independent: resource() })).toEqual([
      ['base', 'independent'],
      ['first', 'second'],
    ]);
  });
  it('reports the full cycle', () => {
    const aInputs: Record<string, string | Ref> = {};
    const bInputs: Record<string, string | Ref> = {};
    const a = resource(aInputs);
    const b = resource(bInputs);
    aInputs.url = ref(b, 'url');
    bInputs.url = ref(a, 'url');
    expect(() => plan({ a, b })).toThrow(CycleError);
    expect(() => plan({ a, b })).toThrow('a -> b -> a');
    try {
      plan({ a, b });
    } catch (error) {
      expect(error).toBeInstanceOf(TinfraError);
      expect(error).toMatchObject({ code: 'dependency_cycle' });
    }
  });
  it('rejects unknown resources and outputs before acquisition', () => {
    const base = resource();
    expect(() => plan({ user: resource({ url: ref(base, 'url') }) })).toThrow('user');
    expect(() => plan({ base, user: resource({ url: ref(base, 'missing') }) })).toThrow(
      'base.missing',
    );
  });

  it('resolves references by binding against the environment it is given', () => {
    const database = handle<{ url: string }>('db');
    const api = resource({ url: ref(database, 'url') });
    expect(plan({ api, db: resource() })).toEqual([['db'], ['api']]);
    expect(plan({ api, db: resource(), other: resource() })).toEqual([['db', 'other'], ['api']]);
  });

  it('names the binding when a reference cannot be resolved', () => {
    const api = resource({ url: ref(handle<{ url: string }>('db'), 'url') });
    expect(() => plan({ api })).toThrow('api.inputs.url references output "url" of binding "db"');
    expect(() =>
      plan({ api, db: { ...resource(), provider: { ...resource().provider, outputs: [] } } }),
    ).toThrow('unknown output db.url');
  });

  it('detects cycles formed through bindings', () => {
    const a = resource({ url: ref(handle<{ url: string }>('b'), 'url') });
    const b = resource({ url: ref(handle<{ url: string }>('a'), 'url') });
    expect(() => plan({ a, b })).toThrow(CycleError);
  });
});
