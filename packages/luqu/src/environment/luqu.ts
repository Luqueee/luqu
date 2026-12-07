import type { HttpClient } from '@luqu/http';
import type { HttpContract } from '@luqu/contracts';
import { LuquError, reapOrphans } from '@luqu/runtime';
import type {
  KeyValueClient,
  RelationalClient,
  DatabaseSchema,
  Importer,
  Plugin,
  Resource,
} from '@luqu/runtime';
import { hostState, onDemand, openSession, startScopes } from './core';
import { nested, plain } from './scope-object';
import type { ClientOptions, Generated } from './clients';
import {
  check,
  fromDefinition,
  include,
  invoke,
  keepClient,
  environment,
  isResource,
  withSource,
  withoutIsolation,
  type State,
} from './core';
import type {
  Bindings,
  ClientBinding,
  Handles,
  Host,
  Names,
  OutputsOf,
  ResourceBinding,
  ScopeKind,
  Selected,
  StartOptions,
  ValueBinding,
  ValueOptions,
  Values,
  SessionScope,
} from './types';
import type { BindingOptions, FactoryBindingOptions, Luqu, SourceBinding } from './types';
import { introspectWithHost, type IntrospectOptions, type IntrospectResult } from './introspect';
import { createTest } from './runner';
import type { LuquTest, Runner } from './types';

class Root<B extends Bindings> implements Luqu<B> {
  readonly #state: State;

  constructor(state: State) {
    this.#state = state;
  }

  use(plugin: Plugin): Root<B>;
  use<const O extends Record<string, Record<string, string>>>(
    importer: Importer<O>,
  ): Root<B & { readonly [K in keyof O & string]: ResourceBinding<O[K]> }>;
  use(source: Plugin | Importer) {
    return new Root(withSource(this.#state, source));
  }

  bind<const Name extends string, R extends Resource>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options?: BindingOptions,
  ): Root<B & { readonly [K in Name]: ResourceBinding<OutputsOf<R>> }>;
  bind<
    const Name extends string,
    R extends Resource<{ readonly url: string }>,
    C extends HttpContract,
  >(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: BindingOptions & { readonly contract: C },
  ): Root<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, HttpClient<C>> }>;
  bind<const Name extends string, R extends Resource<{ readonly url: string }>, Client>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: BindingOptions & { readonly contract: Generated<Client> },
  ): Root<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, Client> }>;
  bind<const Name extends string, R extends Resource, Client>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: FactoryBindingOptions<Client>,
  ): Root<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, Client> }>;
  bind<const Name extends string, R extends Resource, const S extends DatabaseSchema>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: BindingOptions & { readonly schema: S },
  ): Root<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, RelationalClient<S>> }>;
  bind<const Name extends string, R extends Resource>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: BindingOptions & { readonly store: true },
  ): Root<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, KeyValueClient> }>;
  bind(name: string, definition: unknown, options?: ClientOptions & BindingOptions) {
    check(this.#state, name, 'session', []);
    const entries = new Map(this.#state.entries);
    entries.set(name, fromDefinition(definition, options));
    return new Root({ ...this.#state, entries });
  }

  include<const P extends string, O extends Bindings>(
    prefix: P,
    project: Luqu<O>,
  ): Root<B & { readonly [K in keyof O & string as `${P}-${K}`]: O[K] }> {
    if (!(project instanceof Root))
      throw new LuquError('invalid_binding', 'include() needs a project made with luqu');
    return new Root(include(this.#state, prefix, project.#state));
  }

  sources(): Readonly<Record<string, SourceBinding>> {
    const sources: Record<string, SourceBinding> = {};
    for (const [name, entry] of this.#state.entries)
      if (entry.kind === 'resource' && entry.source !== undefined)
        sources[name] = {
          source: entry.source,
          ...(entry.openapi === undefined ? {} : { openapi: entry.openapi }),
        };
    return sources;
  }

  value<
    const Name extends string,
    const S extends ScopeKind,
    const Needs extends readonly (keyof Values<B, S> & string)[],
    V,
  >(
    name: Name,
    factory: (values: Pick<Values<B, S>, Needs[number] & keyof Values<B, S>>) => V | Promise<V>,
    options: ValueOptions<S, Needs, Awaited<V>>,
  ): Root<B & { readonly [K in Name]: ValueBinding<Awaited<V>, S> }>;
  value(name: string, factory: unknown, options: ValueOptions<ScopeKind, readonly string[]>) {
    const needs = options.needs ?? [];
    check(this.#state, name, options.scope, needs);
    if (typeof factory !== 'function')
      throw new LuquError('invalid_binding', `Value binding "${name}" needs a factory function`);
    const entries = new Map(this.#state.entries);
    entries.set(name, {
      kind: 'value',
      scope: options.scope,
      needs,
      build: (values) => invoke(factory, values),
      ...(options.dispose === undefined ? {} : { dispose: options.dispose }),
    });
    return new Root({ ...this.#state, entries });
  }

  with(
    overrides: Readonly<Record<string, unknown>>,
    options: { readonly plugins?: readonly Plugin[] } = {},
  ): Root<B> {
    const entries = new Map(this.#state.entries);
    for (const [name, definition] of Object.entries(overrides)) {
      const entry = entries.get(name);
      if (!entry)
        throw new LuquError('unknown_binding', `Cannot redefine "${name}": it is not bound`);
      if (entry.kind === 'resource') {
        if (typeof definition !== 'function' && !isResource(definition))
          throw new LuquError(
            'invalid_binding',
            `"${name}" is a resource: redefine it with a resource or a factory`,
          );
        entries.set(name, { ...fromDefinition(definition), ...keepClient(entry) });
      } else {
        if (typeof definition !== 'function')
          throw new LuquError(
            'invalid_binding',
            `"${name}" is a value: redefine it with a factory`,
          );
        // The new factory brings its own cleanup: the old `dispose` was written for the old value.
        entries.set(name, {
          kind: 'value',
          scope: entry.scope,
          needs: entry.needs,
          build: (v: Readonly<Record<string, unknown>>) => invoke(definition, v),
        });
      }
    }
    let child = new Root<B>({ ...this.#state, entries });
    for (const plugin of options.plugins ?? []) child = child.#replace(plugin);
    return child;
  }

  #replace(plugin: Plugin): Root<B> {
    return new Root({
      ...this.#state,
      capabilities: { ...this.#state.capabilities, [plugin.capability]: plugin },
    });
  }

  testing(): { readonly inferNeeds: boolean };
  testing(options: { readonly inferNeeds: boolean }): Root<B>;
  testing(options?: { readonly inferNeeds: boolean }) {
    if (options === undefined) return { inferNeeds: this.#state.testing?.inferNeeds ?? false };
    return new Root<B>({ ...this.#state, testing: { inferNeeds: options.inferNeeds } });
  }

  start<const N extends readonly Names<B>[]>(
    names: N,
    options?: StartOptions,
  ): Promise<Selected<B, N[number]> & AsyncDisposable>;
  async start(names: readonly string[], options: StartOptions = {}): Promise<AsyncDisposable> {
    return startScopes(
      names,
      () => openSession(this.#state, names, options),
      nested,
      options.signal,
    );
  }

  host(
    names?: readonly Names<B>[],
    options: Pick<StartOptions, 'signal' | 'onProgress'> = {},
  ): Promise<Host> {
    return hostState(this.#state, names, options);
  }

  session<const N extends readonly Names<B>[]>(
    names: N,
    options?: StartOptions,
  ): Promise<SessionScope<B, N[number]>>;
  async session(names: readonly string[], options: StartOptions = {}) {
    return plain(await openSession(this.#state, names, options));
  }

  test<O extends object>(runner: Runner<O>): LuquTest<B, O> {
    return createTest(this, runner, () => onDemand(this.#state));
  }

  async clean(options: Pick<StartOptions, 'signal'> = {}): Promise<readonly string[]> {
    const { containers } = this.#state.capabilities;
    if (!containers)
      throw new LuquError(
        'missing_capability',
        'No container platform is registered: luqu.use(docker())',
      );
    return reapOrphans(containers, { signal: options.signal ?? AbortSignal.timeout(30_000) });
  }

  async introspect(name: Names<B>, options: IntrospectOptions): Promise<IntrospectResult> {
    const source = environment(this.#state)[name]?.schema;
    if (!source)
      throw new LuquError('missing_schema', `"${name}" is not a resource that offers a schema`);
    const shared = new Root(withoutIsolation(this.#state));
    return introspectWithHost(source, { name, ...options }, () =>
      shared.host([name], options.signal ? { signal: options.signal } : {}),
    );
  }
}

/**
 * The immutable root of a Luqu project. Start from it, add capabilities with `use`, resources with
 * `bind`, values with `value`, and run them with `start` or `scope`.
 *
 * @example
 * ```ts
 * import { luqu } from 'luqu';
 *
 * export default luqu.use(docker()).bind('db', postgres());
 * ```
 */
export const luqu: Luqu = new Root({ entries: new Map(), capabilities: {} });
