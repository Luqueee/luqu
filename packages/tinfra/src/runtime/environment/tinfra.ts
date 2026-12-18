import type { HttpClient } from '../../protocols/clients/http';
import type { HttpContract } from '../../protocols/contracts/http';
import { TinfraError } from '../resources';
import { reapOrphans } from '../containers';
import type { RelationalClient, DatabaseSchema } from '../databases';
import type { GeneratorCapability, Importer, MissingBinary, Plugin, Resource } from '../resources';
import { hostState, missingFor, onDemand, openSession, sessionState, startScopes } from './core';
import { nested, plain } from './scope-object';
import type { ClientOptions, Generated, KeyedClient, KeyedClientOf } from './clients';
import {
  check,
  declareValue,
  fromDefinition,
  inheritOutput,
  include,
  invoke,
  keepClient,
  environment,
  generationCapabilities,
  isResource,
  sourceBindings,
  webBinding,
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
import type { BindingOptions, FactoryBindingOptions, Tinfra, WebBindingMetadata } from './types';
import { introspectWithHost, type IntrospectOptions, type IntrospectResult } from './introspect';
import { createTest } from './runner';
import type { TinfraTest, Runner } from './types';

class Root<B extends Bindings> implements Tinfra<B> {
  readonly #state: State;

  constructor(state: State) {
    this.#state = state;
  }

  use(plugin: Plugin): Root<B>;
  use<const O extends Record<string, Record<string, string>>>(
    importer: Importer<O>,
  ): Root<B & { readonly [K in keyof O & string]: ResourceBinding<O[K]> }>;
  use(source: Plugin | Importer) {
    return inheritOutput(this, new Root(withSource(this.#state, source)));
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
  bind<
    const Name extends string,
    R extends Resource,
    Client,
    const S extends 'test' | undefined = undefined,
  >(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: FactoryBindingOptions<Client> & { readonly clientScope?: S },
  ): Root<
    B & {
      readonly [K in Name]: ClientBinding<OutputsOf<R>, Client> &
        (S extends 'test' ? { readonly clientScope: 'test' } : unknown);
    }
  >;
  bind<const Name extends string, R extends Resource, const S extends DatabaseSchema>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: BindingOptions & { readonly schema: S },
  ): Root<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, RelationalClient<S>> }>;
  /** Declares a key-value store (`store: true`) or a document database (`documents: { database, collections? }`) whose typed client the test receives: `{ url, client }`. */
  bind<const Name extends string, R extends Resource, const O extends BindingOptions & KeyedClient>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: O,
  ): Root<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, KeyedClientOf<O>> }>;
  bind(name: string, definition: unknown, options?: ClientOptions & BindingOptions) {
    check(this.#state, name, 'session', []);
    const entries = new Map(this.#state.entries);
    entries.set(name, fromDefinition(definition, options));
    return inheritOutput(this, new Root({ ...this.#state, entries }));
  }

  include<const P extends string, O extends Bindings>(
    prefix: P,
    project: Tinfra<O>,
  ): Root<B & { readonly [K in keyof O & string as `${P}-${K}`]: O[K] }> {
    if (!(project instanceof Root))
      throw new TinfraError('invalid_binding', 'include() needs a project made with tinfra');
    return inheritOutput(this, new Root(include(this.#state, prefix, project.#state, project)));
  }

  sources() {
    return sourceBindings(this.#state);
  }
  generators(): readonly GeneratorCapability[] {
    return generationCapabilities(this.#state);
  }
  webBinding(name: string): WebBindingMetadata | undefined {
    return webBinding(this.#state, name);
  }

  missingBinaries(names?: readonly string[]): readonly MissingBinary[] {
    return missingFor(this.#state, names);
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
    return inheritOutput(this, new Root(declareValue(this.#state, name, factory, options)));
  }

  with(
    overrides: Readonly<Record<string, unknown>>,
    options: { readonly plugins?: readonly Plugin[] } = {},
  ): Root<B> {
    const entries = new Map(this.#state.entries);
    for (const [name, definition] of Object.entries(overrides)) {
      const entry = entries.get(name);
      if (!entry)
        throw new TinfraError('unknown_binding', `Cannot redefine "${name}": it is not bound`);
      if (entry.kind === 'resource') {
        if (typeof definition !== 'function' && !isResource(definition))
          throw new TinfraError(
            'invalid_binding',
            `"${name}" is a resource: redefine it with a resource or a factory`,
          );
        entries.set(name, { ...fromDefinition(definition), ...keepClient(entry) });
      } else {
        if (typeof definition !== 'function')
          throw new TinfraError(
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
    const capabilities = { ...this.#state.capabilities };
    for (const plugin of options.plugins ?? [])
      Object.assign(capabilities, { [plugin.capability]: plugin });
    return inheritOutput(this, new Root<B>({ ...this.#state, entries, capabilities }));
  }

  pipe<R>(fn: (self: this) => R): R {
    return fn(this);
  }

  testing(): { readonly inferNeeds: boolean };
  testing(options: { readonly inferNeeds: boolean }): Root<B>;
  testing(options?: { readonly inferNeeds: boolean }) {
    if (options === undefined) return { inferNeeds: this.#state.testing?.inferNeeds ?? false };
    return inheritOutput(
      this,
      new Root<B>({ ...this.#state, testing: { inferNeeds: options.inferNeeds } }),
    );
  }

  start<const N extends readonly Names<B>[]>(
    names: N,
    options?: StartOptions,
  ): Promise<Selected<B, N[number]> & AsyncDisposable>;
  async start(names: readonly string[], options: StartOptions = {}): Promise<AsyncDisposable> {
    return startScopes(
      names,
      () => openSession(sessionState(this.#state, this), names, options),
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
    return plain(await openSession(sessionState(this.#state, this), names, options));
  }

  test<O extends object>(runner: Runner<O>): TinfraTest<B, O> {
    return createTest(this, runner, () => onDemand(sessionState(this.#state, this)));
  }

  async clean(options: Pick<StartOptions, 'signal'> = {}): Promise<readonly string[]> {
    const { containers } = this.#state.capabilities;
    if (!containers)
      throw new TinfraError(
        'missing_capability',
        'No container platform is registered: tinfra.use(docker())',
      );
    return reapOrphans(containers, { signal: options.signal ?? AbortSignal.timeout(30_000) });
  }

  async introspect(name: Names<B>, options: IntrospectOptions): Promise<IntrospectResult> {
    const source = environment(this.#state)[name]?.schema;
    if (!source)
      throw new TinfraError('missing_schema', `"${name}" is not a resource that offers a schema`);
    const shared = new Root(withoutIsolation(this.#state));
    return introspectWithHost(source, { name, ...options }, () =>
      shared.host([name], options.signal ? { signal: options.signal } : {}),
    );
  }
}

/**
 * The immutable root of a Tinfra project. Start from it, add capabilities with `use`, resources with
 * `bind`, values with `value`, and run them with `start` or `scope`.
 *
 * @example
 * ```ts
 * import { tinfra } from 'tinfra';
 *
 * export default tinfra.use(docker()).bind('db', postgres());
 * ```
 */
export const tinfra: Tinfra = new Root({ entries: new Map(), capabilities: {}, generators: [] });
