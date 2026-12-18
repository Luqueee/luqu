import { Effect, Exit, Scope } from 'effect';
import type { CloseOptions, ScopeKind, SessionOutputs } from '../../types';
import { acquire, scopedPlan, scopedResources } from '../hosting';
import { attempt, closeLifetime, own, run } from '../lifetime';
import type { Lifetime } from '../lifetime';
import { closure, environment } from '../state';
import type { State } from '../state';
import {
  borrow,
  checkValueScopes,
  enterResources,
  newOutputs,
  withClients,
} from './scoped-resources';
import { build } from './values';

const kinds: readonly ScopeKind[] = ['session', 'suite', 'test'];

function extend(state: State, current: Snapshot, names: readonly string[], lifetime: Lifetime) {
  return Effect.gen(function* () {
    const needed = closure(state, names);
    const plan = scopedPlan(environment(state), needed.resources);
    checkValueScopes(state, plan, needed.values);
    const pending = plan.shared.filter((name) => !Object.hasOwn(current.outputs, name));
    const available = borrow(plan.resources, current.outputs);
    const acquired = yield* own(
      lifetime,
      attempt(() => acquire(available, pending, { capabilities: state.capabilities })),
      (owned) => owned.release(lifetime.failed),
    );
    const fresh = newOutputs(acquired.outputs, current.outputs);
    const opened = yield* withClients(state, plan.resources, fresh, lifetime);
    const outputs = { ...current.outputs, ...fresh };
    const all = new Map([...current.all, ...opened]);
    const forked = new Set(current.forked);
    const testClients = new Set(current.testClients);
    const scoped = scopedResources(plan, needed.resources);
    for (const kind of kinds) {
      const forks = scoped.forks.filter((name) => !forked.has(name));
      yield* enterResources(
        {
          kind,
          state,
          all,
          outputs,
          resources: plan.resources,
          lifetime,
          testClients,
        },
        { forks, deferred: scoped.deferred, clients: needed.resources },
      );
      for (const name of forks) if (plan.resources[name]?.isolate === kind) forked.add(name);
      yield* buildMissing(state, kind, needed.values, { all, lifetime });
    }
    return { all, outputs, forked, testClients };
  });
}

function buildMissing(
  state: State,
  kind: ScopeKind,
  names: readonly string[],
  scope: { readonly all: Map<string, unknown>; readonly lifetime: Lifetime },
) {
  return Effect.gen(function* () {
    for (const name of names) {
      const entry = state.entries.get(name);
      if (entry?.kind === 'value' && entry.scope === kind && !scope.all.has(name))
        yield* build(name, entry, scope.all, scope.lifetime);
    }
  });
}

interface Snapshot {
  readonly all: Map<string, unknown>;
  readonly outputs: SessionOutputs;
  readonly forked: ReadonlySet<string>;
  readonly testClients: ReadonlySet<string>;
}

async function closeAll(lifetimes: readonly Lifetime[], options: CloseOptions) {
  const failures: unknown[] = [];
  for (const lifetime of lifetimes.toReversed()) {
    lifetime.failed = options;
    try {
      await run(closeLifetime(lifetime));
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length)
    throw new AggregateError(failures, 'Failed closing standalone test bindings');
}

export function onDemand(state: State) {
  let current: Snapshot = {
    all: new Map(),
    outputs: {},
    forked: new Set(),
    testClients: new Set(),
  };
  const lifetimes: Lifetime[] = [];
  const requested = new Set<string>();
  let pending = Promise.resolve();
  let closed = false;
  return {
    get(names: readonly string[]) {
      if (closed) throw new Error('Cannot use a binding after its test has finished');
      const result = pending.then(async () => {
        if (!names.every((name) => requested.has(name))) {
          current = await run(
            Effect.gen(function* () {
              const lifetime: Lifetime = { scope: yield* Scope.make(), errors: [] };
              const snapshot = yield* extend(state, current, names, lifetime).pipe(
                Effect.onExit((exit) =>
                  Exit.isFailure(exit)
                    ? Effect.asVoid(Effect.result(closeLifetime(lifetime)))
                    : Effect.void,
                ),
              );
              lifetimes.push(lifetime);
              return snapshot;
            }),
          );
          for (const name of names) requested.add(name);
        }
        return names.map((name) => current.all.get(name));
      });
      pending = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
    async close(options: CloseOptions) {
      closed = true;
      await pending;
      await closeAll(lifetimes, options);
    },
  };
}
