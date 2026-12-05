import { Effect, Exit, Result, Scope } from 'effect';
import { LuquError } from '@luqu/runtime';
import { acquire, attach, attempt, closeLifetime, own, run, SessionError } from './session';
import type { Lifetime } from './session';
import { closure, environment, rank } from './state';
import type { State, ValueEntry } from './state';
import type { Environment, Resource } from '@luqu/runtime';
import type { ScopeKind, StartOptions } from './bindings';

type Values = Map<string, unknown>;

/** The untyped half of a scope; `luqu.ts` gives it its public type. */
export interface Open {
  readonly kind: ScopeKind;
  readonly state: State;
  readonly all: Values;
  readonly names: readonly string[];
  readonly children: Set<Open>;
  close(): Promise<void>;
}

async function disposeOf(value: unknown): Promise<void> {
  if (typeof value !== 'object' || value === null) return;
  for (const key of [Symbol.asyncDispose, Symbol.dispose]) {
    if (!(key in value)) continue;
    const method: unknown = Reflect.get(value, key);
    if (typeof method === 'function') await Reflect.apply(method, value, []);
    return;
  }
}

function build(name: string, entry: ValueEntry, all: Values, lifetime: Lifetime) {
  return Effect.gen(function* () {
    const needs: Record<string, unknown> = {};
    for (const need of entry.needs) {
      if (!all.has(need))
        return yield* Effect.fail(
          new SessionError({
            cause: new LuquError(
              'scope_violation',
              `Binding "${name}" needs "${need}", which is not open in this scope or an enclosing one`,
            ),
          }),
        );
      needs[need] = all.get(need);
    }
    const value = yield* own(
      lifetime,
      attempt(async () => entry.build(Object.freeze(needs))),
      entry.dispose ?? disposeOf,
    );
    all.set(name, value);
    return undefined;
  });
}

interface Parts {
  readonly kind: ScopeKind;
  readonly state: State;
  readonly all: Values;
  readonly names: readonly string[];
  readonly lifetime: Lifetime;
  readonly parent?: Open;
}

function assemble(parts: Parts): Open {
  const children = new Set<Open>();
  let closed: Promise<void> | undefined;
  const open: Open = {
    kind: parts.kind,
    state: parts.state,
    all: parts.all,
    names: parts.names,
    children,
    close() {
      closed ??= run(
        Effect.gen(function* () {
          parts.parent?.children.delete(open);
          for (const child of children) {
            const result = yield* Effect.result(attempt(() => child.close()));
            if (Result.isFailure(result)) parts.lifetime.errors.push(result.failure.cause);
          }
          yield* closeLifetime(parts.lifetime);
        }),
      );
      return closed;
    },
  };
  parts.parent?.children.add(open);
  return open;
}

function fill(parts: Parts, values: readonly string[]) {
  return Effect.gen(function* () {
    for (const name of values) {
      const entry = parts.state.entries.get(name);
      if (entry?.kind === 'value' && rank[entry.scope] === rank[parts.kind])
        yield* build(name, entry, parts.all, parts.lifetime);
    }
    return assemble(parts);
  });
}

function withClients(
  state: State,
  resources: Environment,
  outputs: Readonly<Record<string, Readonly<Record<string, string>>>>,
  lifetime: Lifetime,
) {
  return Effect.gen(function* () {
    const all: Values = new Map();
    for (const [name, ownOutputs] of Object.entries(outputs)) {
      const entry = state.entries.get(name);
      const resource = resources[name];
      if (entry?.kind !== 'resource' || !entry.client || entry.isolate || !resource) {
        all.set(name, ownOutputs);
        continue;
      }
      const clientFactory = entry.client;
      const client = yield* own(
        lifetime,
        attempt(() => clientFactory(ownOutputs, resource)),
        disposeOf,
      );
      all.set(name, { ...ownOutputs, client });
    }
    return all;
  });
}

const forkCleanupMs = 30_000;

/** Whether a scope of `kind` opened in `parent` is where an `isolate` binding gets its copy. */
function forksHere(isolate: 'suite' | 'test', kind: ScopeKind, parent?: Open): boolean {
  return isolate === kind || (kind === 'test' && parent?.kind === 'session');
}

/** Gives one isolated binding its private copy, owned by the lifetime of `parts`. */
function forkOne(parts: Parts, name: string, resource: Resource) {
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
          signal: AbortSignal.timeout(resource.timeoutMs ?? forkCleanupMs * 2),
        }),
      ),
      (value) => value.release({ signal: AbortSignal.timeout(forkCleanupMs) }),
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
function fork(parts: Parts, resources: readonly string[]) {
  return Effect.gen(function* () {
    const environments = environment(parts.state);
    for (const name of resources) {
      const resource = environments[name];
      if (resource) yield* forkOne(parts, name, resource);
    }
  });
}

/** The session scope: acquires the resources the names need and builds the session values. */
export async function openSession(
  state: State,
  names: readonly string[],
  options: StartOptions,
): Promise<Open> {
  const program = Effect.gen(function* () {
    const lifetime: Lifetime = { scope: yield* Scope.make(), errors: [] };
    return yield* Effect.gen(function* () {
      const { needed, resources } = yield* Effect.try({
        try: () => ({ needed: closure(state, names), resources: environment(state) }),
        catch: (cause) => new SessionError({ cause }),
      });
      const acquired = yield* own(
        lifetime,
        attempt(async () =>
          options.outputs
            ? attach(resources, needed.resources, options.outputs)
            : acquire(resources, needed.resources, {
                capabilities: state.capabilities,
                ...(options.signal ? { signal: options.signal } : {}),
              }),
        ),
        (value) => value.release(),
      );
      const all = yield* withClients(state, resources, acquired.outputs, lifetime);
      return yield* fill({ kind: 'session', state, all, names, lifetime }, needed.values);
    }).pipe(
      Effect.onExit((exit) =>
        Exit.isFailure(exit) ? Effect.asVoid(Effect.result(closeLifetime(lifetime))) : Effect.void,
      ),
    );
  });
  return run(program, options.signal);
}

/** A suite or test scope inside `parent`: builds only the values of its own kind. */
export async function openChild(
  parent: Open,
  kind: 'suite' | 'test',
  names: readonly string[],
): Promise<Open> {
  if (rank[kind] <= rank[parent.kind])
    throw new LuquError(
      'scope_violation',
      `A ${kind} scope cannot be opened inside a ${parent.kind} scope`,
    );
  const needed = closure(parent.state, names);
  for (const name of needed.resources)
    if (!parent.all.has(name))
      throw new LuquError(
        'missing_resource',
        `Resource "${name}" was not acquired by the session scope; add it to its names`,
      );
  for (const name of needed.values) {
    const entry = parent.state.entries.get(name);
    if (entry?.kind === 'value' && rank[entry.scope] < rank[kind] && !parent.all.has(name))
      throw new LuquError(
        'scope_violation',
        `Binding "${name}" (${entry.scope}) was not opened by an enclosing scope; add it to its names`,
      );
  }
  return run(
    Effect.gen(function* () {
      const lifetime: Lifetime = { scope: yield* Scope.make(), errors: [] };
      const all: Values = new Map(parent.all);
      const parts = { kind, state: parent.state, all, names, lifetime, parent };
      return yield* Effect.gen(function* () {
        yield* fork(parts, needed.resources);
        return yield* fill(parts, needed.values);
      }).pipe(
        Effect.onExit((exit) =>
          Exit.isFailure(exit)
            ? Effect.asVoid(Effect.result(closeLifetime(lifetime)))
            : Effect.void,
        ),
      );
    }),
  );
}
