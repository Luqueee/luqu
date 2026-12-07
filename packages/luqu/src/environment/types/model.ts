import type {
  KeyValueClient,
  RelationalClient,
  DatabaseSchema,
  Importer,
  Plugin,
  Resource,
} from '@luqu/runtime';
import type { HttpClient } from '@luqu/http';
import type { HttpContract } from '@luqu/contracts';
import type { Generated } from '../clients';
import type {
  Bindings,
  ClientBinding,
  Handles,
  NoBindings,
  OutputsOf,
  Overrides,
  ResourceBinding,
  ScopeKind,
  StartOptions,
  ValueBinding,
  ValueOptions,
  Values,
} from './bindings';
import type { BindingOptions, FactoryBindingOptions, SourceBinding } from './options';
import type { Running } from './runner';

/**
 * An immutable project description: capabilities, resources and values, composed by name.
 *
 * Methods return new descriptions; importing starts nothing. Resources start through `start` or `scope`.
 *
 * @typeParam B - The bindings declared so far. It grows with every `bind`, which is what types
 * `start(['api'])` and the handles of the next factory.
 * @example
 * ```ts
 * const lq = luqu
 *   .use(docker())
 *   .bind('db', postgres())
 *   .bind('api', ({ db }) =>
 *     service({ command: ['./api'], env: { DATABASE_URL: ref(db, 'url') }, ready: { type: 'http', path: '/health' } }),
 *   );
 *
 * await using env = await lq.start(['api']);
 * ```
 */
export interface Luqu<B extends Bindings = NoBindings> extends Running<B> {
  /**
   * Registers a platform capability, such as where containers run.
   *
   * @param plugin - A capability plugin, for example `docker()` from `@luqu/containers`.
   * @returns A new `Luqu` with the capability; this one is unchanged.
   * @throws If the capability is already registered here. A child made with `Luqu.with` can replace it.
   */
  use(plugin: Plugin): Luqu<B>;
  /**
   * Binds every resource an importer describes, each under its own name.
   *
   * @typeParam O - The outputs of each imported resource, by name.
   * @param importer - What describes the resources, for example `compose('./compose.yaml')` from `@luqu/compose`.
   * @returns A new `Luqu` that knows every imported name and its outputs.
   * @throws If an imported name is already bound.
   * @example
   * ```ts
   * luqu.use(compose<Infra>('./compose.yaml')).bind('api', ({ db }) => service({ ..., env: { DB: ref(db, 'port') } }));
   * ```
   */
  use<const O extends Record<string, Record<string, string>>>(
    importer: Importer<O>,
  ): Luqu<B & { readonly [K in keyof O & string]: ResourceBinding<O[K]> }>;
  /**
   * Declares a resource under a name.
   *
   * @param name - Unique in this scope; it is the key of the resource in `start` results and errors.
   * @param definition - The resource, or a factory that receives the handles of the resources bound
   * before it. A factory is where `ref(handle, 'output')` dependencies are written; it runs when
   * a session opens, so keep it a pure description.
   * @param options - Optional deadline for acquiring the resource and waiting for readiness, and
   * `isolate: 'test' | 'suite'` to give each test, or each test file, a private copy of a resource that
   * holds data (for example a PostgreSQL database). Its owned dependents start in the same scope.
   * `keep: 'on-failure'` (needs `isolate`) keeps the copy of a failed test and reports where it is;
   * `with` keeps all of these binding options.
   * @returns A new `Luqu` that knows the name and the resource's outputs.
   * @throws If the name is already bound; redefine it in a child with `Luqu.with`. Using the binding
   * later fails with `isolation_unsupported` if the resource cannot isolate itself or is borrowed.
   * A value cannot depend on a binding that changes in a shorter scope.
   * @example
   * ```ts
   * luqu.bind('db', postgres()).bind('api', ({ db }) => service({ ..., env: { DB: ref(db, 'url') } }));
   * ```
   */
  bind<const Name extends string, R extends Resource>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options?: BindingOptions,
  ): Luqu<B & { readonly [K in Name]: ResourceBinding<OutputsOf<R>> }>;
  /**
   * Declares a service whose HTTP API is described by a contract: the test gets `{ url, client }`.
   *
   * @typeParam R - The resource; it must expose a `url` output, as `service` does.
   * @typeParam C - The contract, for example from `http.define`.
   * @param name - Unique in this scope.
   * @param definition - The resource, or a factory that receives the handles of earlier resources.
   * @param options - `contract` and optional `timeoutMs` deadline; `with` keeps both.
   * @returns A new `Luqu` whose `name` yields `{ url, client }`, the client typed by the contract.
   * @throws If the name is already bound.
   * @example
   * ```ts
   * luqu.bind('api', service({ command: ['./api'], ready: { type: 'http', path: '/health' } }), { contract });
   * ```
   */
  bind<
    const Name extends string,
    R extends Resource<{ readonly url: string }>,
    C extends HttpContract,
  >(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: BindingOptions & { readonly contract: C },
  ): Luqu<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, HttpClient<C>> }>;
  /**
   * Declares a service using a generated contract.
   * @param name - Unique binding name.
   * @param definition - Resource or resource factory.
   * @param options - Generated contract and optional source and deadline.
   * @returns A project whose binding includes the generated client.
   * @throws If the name is already bound.
   */
  bind<const Name extends string, R extends Resource<{ readonly url: string }>, Client>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: BindingOptions & { readonly contract: Generated<Client> },
  ): Luqu<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, Client> }>;
  bind<const Name extends string, R extends Resource, Client>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: FactoryBindingOptions<Client>,
  ): Luqu<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, Client> }>;
  /**
   * Declares a database whose generated schema types the read access: the test gets `{ url, client }`.
   *
   * @typeParam S - The `schema` that `luqu introspect` generated.
   * @param name - Unique in this scope.
   * @param definition - A resource that offers a client, such as `postgres()`.
   * @param options - `schema` and optional `timeoutMs` deadline; `with` keeps both.
   * @returns A new `Luqu` whose `name` yields `{ url, client }`, a `RelationalClient<S>` for assertions.
   * @throws If the name is already bound, or at session start if the resource offers no client.
   * @example
   * ```ts
   * luqu.bind('db', postgres(), { schema });
   * // test: await db.client.get('users', 1), db.client.find('users', { name: 'Ana' })
   * ```
   */
  bind<const Name extends string, R extends Resource, const S extends DatabaseSchema>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: BindingOptions & { readonly schema: S },
  ): Luqu<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, RelationalClient<S>> }>;
  /** Declares a key-value store whose `KeyValueClient` the test receives: `{ url, client }`. */
  bind<const Name extends string, R extends Resource>(
    name: Name,
    definition: R | ((handles: Handles<B>) => R),
    options: BindingOptions & { readonly store: true },
  ): Luqu<B & { readonly [K in Name]: ClientBinding<OutputsOf<R>, KeyValueClient> }>;
  /**
   * Declares a value built in the test process: a database helper, a generated client, a fake clock.
   *
   * The factory runs once per instance of its scope and receives exactly the bindings in `needs`.
   * When its scope closes the value is cleaned up with `dispose`, or, if that is omitted, with its own
   * `[Symbol.asyncDispose]` or `[Symbol.dispose]`.
   *
   * @param name - Unique in this scope.
   * @param factory - Builds the value; may be async.
   * @param options - `scope` (`session`, `suite` or `test`), `needs` and an optional `dispose` that cleans the value up.
   * @returns A new `Luqu` that knows the name, the value type and its scope.
   * @throws If the name is already bound, a need is not bound before this binding, or a need lives
   * shorter than this binding (a `suite` value cannot need a `test` value).
   * @remarks Values live in the test process. To influence a running service, pass configuration
   * through `env` or declare a fake service as a resource.
   * @example
   * ```ts
   * luqu
   *   .bind('db', postgres())
   *   .value('users', ({ db }) => createUsersRepo(db.url), { scope: 'test', needs: ['db'] })
   *   .value('scratch', () => mkdtemp(join(tmpdir(), 'test-')), {
   *     scope: 'test',
   *     dispose: (dir) => rm(dir, { recursive: true, force: true }),
   *   });
   * ```
   */
  value<
    const Name extends string,
    const S extends ScopeKind,
    const Needs extends readonly (keyof Values<B, S> & string)[],
    V,
  >(
    name: Name,
    factory: (values: Pick<Values<B, S>, Needs[number] & keyof Values<B, S>>) => V | Promise<V>,
    options: ValueOptions<S, Needs, Awaited<V>>,
  ): Luqu<B & { readonly [K in Name]: ValueBinding<Awaited<V>, S> }>;
  /**
   * Adds every binding of another project under `prefix-`, so two projects can each have an `api`.
   * References between the included bindings follow the new names; the project itself is
   * unchanged and still works alone. A capability it registers is kept unless this one has it.
   *
   * @param prefix - Lowercase letters, digits and hyphens, starting with a letter.
   * @param project - The project to include, for example the default export of its configuration.
   * @returns A new `Luqu` whose bindings are this one's and the project's, as `prefix-name`.
   * @throws If a prefixed name is already bound; the message names both.
   * @example
   * ```ts
   * export default luqu.include('billing', billing).include('web', web);
   * ```
   */
  include<const P extends string, O extends Bindings>(
    prefix: P,
    project: Luqu<O>,
  ): Luqu<B & { readonly [K in keyof O & string as `${P}-${K}`]: O[K] }>;
  /**
   * A child that explicitly redefines bindings, and optionally capabilities, by name. The parent is
   * unchanged, and every dependent follows the redefinition because references are by name.
   *
   * @param overrides - New definitions by name: a resource or factory for a resource, a factory for
   * a value (its scope and `needs` are kept). The new resource is not required to have the same
   * outputs in the types; a missing output is reported when it is planned, naming the binding.
   * @param options - `plugins` replace capabilities in the child.
   * @returns The child.
   * @throws If a name is not bound, or the definition does not fit the kind of binding.
   * @example
   * ```ts
   * const staging = lq.with({ db: external({ url: process.env.DATABASE_URL ?? '' }) });
   * ```
   */
  with(overrides: Overrides<B>, options?: { readonly plugins?: readonly Plugin[] }): Luqu<B>;
  /** Reads the configuration of this project's managed test runner. */
  testing(): { readonly inferNeeds: boolean };
  /** Configures static inference of test dependencies in the managed runner. */
  testing(options: { readonly inferNeeds: boolean }): Luqu<B>;
  /** Returns the discovery sources declared on resource bindings. */
  sources(): Readonly<Record<string, SourceBinding>>;
  /**
   * Removes the containers that earlier runs left behind and whose process no longer exists; the
   * same sweep a session does when it starts (`luqu clean`).
   *
   * @param options - `signal`: cancels the sweep; by default it gives up after 30 s.
   * @returns The ids of the containers it removed.
   * @throws If no container platform is registered with `use`.
   */
  clean(options?: Pick<StartOptions, 'signal'>): Promise<readonly string[]>;
}
