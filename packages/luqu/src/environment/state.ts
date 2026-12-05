import { handle, LuquError } from '@luqu/runtime';
import type {
  Capabilities,
  Environment,
  Handle,
  Importer,
  IsolationScope,
  Plugin,
  Ref,
  Resource,
} from '@luqu/runtime';
import type { ServiceSource } from '../config';
import type { ScopeKind } from './bindings';
import { clientOf } from './clients';
import type { ClientOptions } from './clients';
import type { ClientFactory } from './clients';

export interface ResourceEntry {
  readonly kind: 'resource';
  readonly build: (handles: Readonly<Record<string, Handle>>) => unknown;
  /** Adds `client` to what the test receives for this resource, built from its outputs. */
  readonly client?: ClientFactory;
  readonly timeoutMs?: number;
  /** A private copy of the resource per scope of this kind; see `Resource.isolate`. */
  readonly isolate?: IsolationScope;
  readonly source?: ServiceSource;
  readonly openapi?: string;
}

export interface ValueEntry {
  readonly kind: 'value';
  readonly scope: ScopeKind;
  readonly needs: readonly string[];
  readonly build: (values: Readonly<Record<string, unknown>>) => unknown;
  readonly dispose?: (value: unknown) => void | Promise<void>;
}

export type Entry = ResourceEntry | ValueEntry;

export interface State {
  readonly entries: ReadonlyMap<string, Entry>;
  readonly capabilities: Capabilities;
}

export const rank: Readonly<Record<ScopeKind, number>> = { session: 0, suite: 1, test: 2 };
export function invoke(fn: unknown, argument: unknown): unknown {
  if (typeof fn !== 'function') throw new TypeError('Expected a function');
  const result: unknown = Reflect.apply(fn, undefined, [argument]);
  return result;
}

function checkSource(options?: { readonly source?: ServiceSource; readonly openapi?: string }) {
  if (options?.openapi !== undefined && options.source === undefined)
    throw new LuquError('invalid_binding', 'OpenAPI output requires a source');
}

function settings(
  options?: Pick<ResourceEntry, 'timeoutMs' | 'isolate' | 'source' | 'openapi'>,
): Pick<ResourceEntry, 'timeoutMs' | 'isolate' | 'source' | 'openapi'> {
  return {
    ...(options?.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options?.isolate === undefined ? {} : { isolate: options.isolate }),
    ...(options?.source === undefined ? {} : { source: options.source }),
    ...(options?.openapi === undefined ? {} : { openapi: options.openapi }),
  };
}

export function fromDefinition(
  definition: unknown,
  options?: ClientOptions & {
    readonly timeoutMs?: number;
    readonly isolate?: IsolationScope;
    readonly source?: ServiceSource;
    readonly openapi?: string;
  },
): Entry {
  checkSource(options);
  const client = clientOf(options);
  const build =
    typeof definition === 'function'
      ? (handles: unknown) => invoke(definition, handles)
      : () => definition;
  return {
    kind: 'resource',
    build,
    ...(client ? { client } : {}),
    ...settings(options),
  };
}

export function keepClient(
  entry: ResourceEntry,
): Pick<ResourceEntry, 'client' | 'timeoutMs' | 'isolate' | 'source' | 'openapi'> {
  return {
    ...(entry.client ? { client: entry.client } : {}),
    ...(entry.timeoutMs === undefined ? {} : { timeoutMs: entry.timeoutMs }),
    ...(entry.isolate === undefined ? {} : { isolate: entry.isolate }),
    ...(entry.source === undefined ? {} : { source: entry.source }),
    ...(entry.openapi === undefined ? {} : { openapi: entry.openapi }),
  };
}

export function check(
  state: State,
  name: string,
  scope: ScopeKind,
  needs: readonly string[],
): void {
  if (state.entries.has(name))
    throw new LuquError(
      'name_taken',
      `Binding "${name}" already exists in this scope; redefine it with with()`,
    );
  for (const need of needs) {
    const entry = state.entries.get(need);
    if (!entry)
      throw new LuquError(
        'unknown_binding',
        `Binding "${name}" needs "${need}", which is not bound before it`,
      );
    if (entry.kind === 'resource' && entry.isolate && rank[entry.isolate] > rank[scope])
      throw new LuquError(
        'scope_violation',
        `Binding "${name}" (${scope}) cannot need "${need}": it is isolated per ${entry.isolate}, so it changes ${entry.isolate === 'test' ? 'for every test' : 'for every test file'}`,
      );
    if (entry.kind === 'value' && rank[entry.scope] > rank[scope])
      throw new LuquError(
        'scope_violation',
        `Binding "${name}" (${scope}) cannot need "${need}" (${entry.scope}): it lives shorter`,
      );
  }
}

function repoint(
  inputs: Resource['inputs'],
  replaced: ReadonlyMap<object, string>,
): Resource['inputs'] {
  const result: Record<string, string | Ref> = {};
  for (const [key, value] of Object.entries(inputs)) {
    if (typeof value === 'string' || !('resource' in value)) {
      result[key] = value;
      continue;
    }
    const binding = replaced.get(value.resource);
    result[key] =
      binding === undefined ? value : { type: 'luqu.ref', binding, output: value.output };
  }
  return result;
}

export function isResource(value: unknown): value is Resource {
  return (
    typeof value === 'object' &&
    value !== null &&
    'provider' in value &&
    'inputs' in value &&
    'kind' in value
  );
}

/** Evaluates every resource definition, giving each the handles of the resources declared before it. */
export function environment(state: State): Environment {
  const handles: Record<string, Handle> = {};
  const result: Record<string, Resource> = {};
  const replaced = new Map<object, string>();
  for (const [name, entry] of state.entries) {
    if (entry.kind !== 'resource') continue;
    const built = entry.build({ ...handles });
    if (!isResource(built))
      throw new LuquError(
        'invalid_binding',
        `Binding "${name}" is a resource but its factory returned something else; pass { scope } to bind a value`,
      );
    replaced.set(built, name);
    result[name] =
      entry.timeoutMs === undefined && entry.isolate === undefined
        ? built
        : {
            ...built,
            ...(entry.timeoutMs === undefined ? {} : { timeoutMs: entry.timeoutMs }),
            ...(entry.isolate === undefined ? {} : { isolate: entry.isolate }),
          };
    handles[name] = handle(name);
  }
  if (
    [...state.entries.values()].some(
      (entry) =>
        entry.kind === 'resource' && (entry.timeoutMs !== undefined || entry.isolate !== undefined),
    )
  ) {
    for (const [name, resource] of Object.entries(result)) {
      result[name] = { ...resource, inputs: repoint(resource.inputs, replaced) };
    }
  }
  return result;
}

/**
 * The same state without `isolate`, to read the shared resource as introspection does: a template
 * and its migration would be wasted work.
 */
export function withoutIsolation(state: State): State {
  const entries = [...state.entries].map(([name, entry]): [string, Entry] => {
    if (entry.kind !== 'resource' || entry.isolate === undefined) return [name, entry];
    const { isolate: _isolate, ...shared } = entry;
    return [name, shared];
  });
  return { ...state, entries: new Map(entries) };
}

export interface Closure {
  /** Resources to acquire; the runtime adds whatever they reference. */
  readonly resources: readonly string[];
  /** Values to build, in declaration order. */
  readonly values: readonly string[];
}

/** The bindings that `names` need: the names themselves and, for values, the bindings in `needs`. */
export function closure(state: State, names: readonly string[]): Closure {
  const resources = new Set<string>();
  const values = new Set<string>();
  const visit = (name: string): void => {
    const entry = state.entries.get(name);
    if (!entry) throw new LuquError('unknown_binding', `Unknown binding "${name}"`);
    if (entry.kind === 'resource') resources.add(name);
    else if (!values.has(name)) {
      entry.needs.forEach(visit);
      values.add(name);
    }
  };
  names.forEach(visit);
  return {
    resources: [...resources],
    values: [...state.entries.keys()].filter((name) => values.has(name)),
  };
}

/**
 * Registers a container plugin, or binds every resource of an importer under its own name; a
 * capability or a name that is already registered is an error.
 */
export function withSource(state: State, source: Plugin | Importer): State {
  if (!('resources' in source)) {
    const { capabilities } = state;
    if (Object.hasOwn(capabilities, source.capability))
      throw new LuquError(
        'capability_registered',
        `Capability "${source.capability}" is already registered in this scope`,
      );
    return { ...state, capabilities: { ...capabilities, [source.capability]: source } };
  }
  const importer = source;
  const entries = new Map(state.entries);
  for (const [name, resource] of Object.entries(importer.resources)) {
    if (entries.has(name))
      throw new LuquError('name_taken', `Cannot import "${name}": it is already bound`);
    entries.set(name, { kind: 'resource', build: () => resource });
  }
  return { ...state, entries };
}
