import { Effect } from 'effect';
import type { Resource } from '@luqu/runtime';
import { attempt, disposeOf, own } from '../lifetime';
import type { Lifetime } from '../lifetime';
import { environment } from '../state';
import type { State } from '../state';
import type { ScopeKind } from '../../types';
import { forkTimeoutMs, settle } from './settle';

/** What forking needs of a scope that is being opened. */
export interface ForkParts {
  readonly kind: ScopeKind;
  readonly state: State;
  readonly all: Map<string, unknown>;
  readonly lifetime: Lifetime;
  readonly parent?: { readonly kind: ScopeKind };
}

/** Whether a scope of `kind` opened in `parent` is where an `isolate` binding gets its copy. */
function forksHere(
  isolate: 'suite' | 'test',
  kind: ScopeKind,
  parent?: ForkParts['parent'],
): boolean {
  return isolate === kind || (kind === 'test' && parent?.kind === 'session');
}

/** Gives one isolated binding its private copy, owned by the lifetime of `parts`. */
function forkOne(parts: ForkParts, name: string, resource: Resource) {
  const { all, lifetime } = parts;
  return Effect.gen(function* () {
    const entry = parts.state.entries.get(name);
    const { isolation } = resource;
    if (entry?.kind !== 'resource' || !entry.isolate || !isolation) return;
    const { isolate, client: clientFactory } = entry;
    if (!forksHere(isolate, parts.kind, parts.parent)) return;
    const shared = Object.fromEntries(
      Object.entries(all.get(name) ?? {}).filter(([, value]) => typeof value === 'string'),
    );
    const copy = yield* own(
      lifetime,
      attempt(() =>
        isolation.fork(shared, {
          scope: isolate,
          signal: AbortSignal.timeout(resource.timeoutMs ?? forkTimeoutMs),
        }),
      ),
      (value) => settle(name, value, lifetime.failed, entry.keep !== undefined),
    );
    const client = clientFactory
      ? yield* own(
          lifetime,
          attempt(() => clientFactory(copy.outputs, resource)),
          disposeOf,
        )
      : undefined;
    all.set(name, client ? { ...copy.outputs, client } : copy.outputs);
  });
}

/** Replaces the shared outputs of isolated bindings with private copies. */
export function fork(parts: ForkParts, resources: readonly string[]) {
  return Effect.gen(function* () {
    const environments = environment(parts.state);
    for (const name of resources) {
      const resource = environments[name];
      if (resource) yield* forkOne(parts, name, resource);
    }
  });
}
