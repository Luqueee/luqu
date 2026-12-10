# Public API: luqu

<!-- Changes require maintainer review. -->

## Exports

````text
export type { ColumnSchema } from '@luqu/runtime';

export type { ColumnType } from '@luqu/runtime';

export { container } from '@luqu/runtime';

export type { DatabaseSchema } from '@luqu/runtime';

export { defineHttpContract } from '@luqu/contracts';

export { external } from '@luqu/runtime';

export type { GetOperation } from '@luqu/contracts';

export { handle } from '@luqu/runtime';

export type { HttpContract } from '@luqu/contracts';

export type { Importer } from '@luqu/runtime';

export type { Key } from '@luqu/runtime';

export type { KeyValueClient } from '@luqu/runtime';

export { LuquError } from '@luqu/runtime';

export type { Plugin } from '@luqu/runtime';

export { ref } from '@luqu/runtime';

export type { RelationalClient } from '@luqu/runtime';

export type { Row } from '@luqu/runtime';

export type { SchemaSource } from '@luqu/runtime';

export { service } from '@luqu/runtime';

export type { TableSchema } from '@luqu/runtime';

export type { Where } from '@luqu/runtime';

/** A validated service manifest carrying the generated client type. */
export interface Generated<Client> {
    readonly [generatedBrand]: true;
    readonly service: ManifestService;
    readonly client?: Client;
}

/**
 * Validates a generated service manifest for `Luqu.bind`.
 * @typeParam Client - The generated client interface.
 * @param value - The service manifest.
 * @returns A branded generated contract.
 * @throws If the manifest has an invalid shape.
 * @example
 * ```ts
 * const contract = generated<MyClient>({ definitions: {}, operations: [] });
 * ```
 */
export declare function generated<Client>(value: ManifestService): Generated<Client>;

export interface LuquSources {
    readonly express: ExpressSourceOptions;
    readonly fastify: FastifySourceOptions;
    readonly fiber: FiberSourceOptions;
    readonly gin: GinSourceOptions;
    readonly descriptor: {
        readonly path: string;
        readonly methods?: readonly string[];
    };
    readonly web: {
        readonly path?: string;
        readonly driver?: 'playwright' | 'puppeteer';
    };
}

export type ClientFactory<Client> = (outputs: Readonly<Record<string, string>>, context: {
    readonly signal: AbortSignal;
    readonly outputRoot: string;
    readonly outputProject?: string;
}) => Promise<Client>;

/** Options of `Luqu.introspect`. */
export interface IntrospectOptions {
    /** Directory that holds the generated files; the schema goes to `<dir>/<name>/schema.ts`. */
    readonly dir: string;
    /** Compare with the file on disk instead of writing it; see {@link IntrospectResult.stale}. */
    readonly check?: boolean;
    /** Directory the migration command runs in; defaults to the working directory. */
    readonly cwd?: string;
    /** Cancels the run and releases the database. */
    readonly signal?: AbortSignal;
}

/** What `Luqu.introspect` reports. */
export interface IntrospectResult {
    /** The generated file: written, or compared with when `check` was set. */
    readonly path: string;
    /** What was read from the database. */
    readonly schema: DatabaseSchema;
    /** The file is missing or differs from the schema; with `check` nothing was written. */
    readonly stale: boolean;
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
export declare const luqu: Luqu;

/**
 * How long a binding lives.
 *
 * - `session`: once per run. Infrastructure (databases, services) lives here.
 * - `suite`: once per test file.
 * - `test`: once per test; every test gets a fresh value.
 *
 * A binding may only use bindings that live at least as long as it does.
 */
export type ScopeKind = 'session' | 'suite' | 'test';

/** Type-level record of a bound resource: its outputs. Appears in the type of a {@link Luqu}. */
export interface ResourceBinding<Outputs extends Record<string, string>> {
    readonly kind: 'resource';
    readonly outputs: Outputs;
}

/**
 * A bound resource that also hands the test a typed client; see `Luqu.bind` with a `contract`.
 *
 * @typeParam Client - The type of the `client` the test receives next to the outputs.
 */
export interface ClientBinding<Outputs extends Record<string, string>, Client> extends ResourceBinding<Outputs> {
    readonly client: Client;
}

/** Type-level record of a bound value: its type and scope. Appears in the type of a {@link Luqu}. */
export interface ValueBinding<Value, Kind extends ScopeKind> {
    readonly kind: 'value';
    readonly value: Value;
    readonly scope: Kind;
}

/** The bindings a {@link Luqu} knows, by name. */
export type Bindings = Readonly<Record<string, ResourceBinding<Record<string, string>> | ValueBinding<unknown, ScopeKind>>>;

/** The names bound in `B`. */
export type Names<B extends Bindings> = keyof B & string;

/**
 * Typed stand-ins for the resources bound so far.
 *
 * A resource factory receives them and turns them into `ref(handle, 'output')` inputs; a misspelled
 * name or output does not compile.
 */
export type Handles<B extends Bindings> = {
    readonly [K in keyof B as B[K] extends ResourceBinding<Record<string, string>> ? K : never]: B[K] extends ResourceBinding<infer O> ? Handle<O> : never;
};

/** What a binding yields to the test: the outputs of a resource, or the value its factory built. */
export type ValueOf<Binding, S extends ScopeKind = 'test'> = Binding extends ResourceBinding<infer O> ? Readonly<O> & (Binding extends {
    readonly client: infer C;
} ? Binding extends {
    readonly clientScope: 'test';
} ? S extends 'test' ? {
    readonly client: C;
} : unknown : {
    readonly client: C;
} : unknown) : Binding extends ValueBinding<infer V, ScopeKind> ? V : never;

/** The values a factory of scope `S` may be given: resources, and values that live at least as long. */
export type Values<B extends Bindings, S extends ScopeKind = 'test'> = {
    readonly [K in keyof B as B[K] extends ValueBinding<unknown, infer T> ? T extends Visible<S> ? K : never : K]: ValueOf<B[K], S>;
};

/** Options of a value binding. */
export interface ValueOptions<Kind extends ScopeKind, Needs extends readonly string[], Value = unknown> {
    /** When the factory runs and how long its value lives. */
    readonly scope: Kind;
    /**
     * Bindings the factory reads. It receives exactly these, so dependencies are explicit and never
     * inferred from the function. Defaults to none.
     */
    readonly needs?: Needs;
    /**
     * Cleans the value up when its scope closes, even if the test failed. It replaces the value's own
     * `[Symbol.asyncDispose]` / `[Symbol.dispose]`, which is still used when this is omitted.
     */
    readonly dispose?: (value: Value) => void | Promise<void>;
}

/** The outputs of acquired resources by binding name; plain strings, so they can cross a process boundary. */
export type SessionOutputs = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** Options for opening a run. */
export interface StartOptions {
    /** Cancels the start, or a running session, and releases everything that was acquired. */
    readonly signal?: AbortSignal;
    /**
     * Attaches to shared resources acquired by `Luqu.host`. Shorter scopes still start and release
     * their own dependents of isolated resources. Every requested resource must be present in the
     * host's outputs; an empty record marks one that starts in a shorter scope.
     */
    readonly outputs?: SessionOutputs;
    /** Called while resources are acquired, for example with the lines of an image build. */
    readonly onProgress?: (event: ProgressEvent) => void;
}

/** Resources acquired by a process on behalf of others; see `Luqu.host`. */
export interface Host extends AsyncDisposable {
    /** Shared outputs and deferred binding names, to pass unchanged as `StartOptions.outputs`. */
    readonly outputs: SessionOutputs;
    /** Releases the resources, in reverse order. Calling it again returns the same result. */
    close(): Promise<void>;
    /** Describes the isolated copies that still exist, such as the ones kept after a failed test. */
    kept(): Promise<readonly string[]>;
}

/** The values of the requested names `N`, typed per binding. */
export type Selected<B extends Bindings, N extends string, S extends ScopeKind = 'test'> = {
    readonly [K in N & keyof B]: ValueOf<B[K], S>;
};

/**
 * One open level of a run. Closing it releases what it opened, in reverse order.
 *
 * @remarks `AsyncDisposable`: `await using scope = await lq.session([...])` closes it for you.
 */
export interface Scope<B extends Bindings, N extends string, S extends ScopeKind = 'test'> extends AsyncDisposable {
    /** Which level this is. */
    readonly kind: S;
    /** The requested bindings that exist at this level or an enclosing one. */
    readonly values: Selected<B, N, S>;
    /**
     * Closes the open scopes inside this one, then releases what this one opened, in reverse order.
     * Calling it again returns the same result. If several cleanups fail, the errors are aggregated.
     *
     * @param options - `failed: true` keeps the data of bindings declared with `keep: 'on-failure'`.
     */
    close(options?: CloseOptions): Promise<void>;
}

/** The longest-lived scope, opened with `Luqu.session`: one per run. */
export interface SessionScope<B extends Bindings, N extends string> extends Scope<B, N, 'session'> {
    /**
     * Opens the scope of one test file inside this session. It builds only the `suite` values and
     * reuses what the session opened.
     *
     * @param names - The bindings wanted; their resources must have been acquired by the session.
     * @returns The suite scope; close it (or `await using`) when the file ends.
     * @throws If a binding of a longer-lived scope was not opened by the session.
     * @example
     * ```ts
     * const suite = await session.suite(['db', 'users']);
     * ```
     */
    suite<const M extends readonly Names<B>[]>(names: M): Promise<SuiteScope<B, M[number]>>;
    /**
     * Opens the scope of one test directly inside this session; every `test` value is built fresh.
     *
     * @param names - The bindings wanted.
     * @returns The test scope; close it when the test ends.
     * @throws Like {@link SessionScope.suite}.
     */
    test<const M extends readonly Names<B>[]>(names: M): Promise<Scope<B, M[number]>>;
}

/** The scope of one test file, opened with `SessionScope.suite`. */
export interface SuiteScope<B extends Bindings, N extends string> extends Scope<B, N, 'suite'> {
    /**
     * Opens the scope of one test: every `test` value is built fresh and released with it.
     *
     * @param names - The bindings wanted; their resources must have been acquired by the session.
     * @returns The test scope; close it (or `await using`) when the test ends.
     * @throws If a binding of a longer-lived scope was not opened by an enclosing scope.
     * @example
     * ```ts
     * const test = await suite.test(['user']);
     * ```
     */
    test<const M extends readonly Names<B>[]>(names: M): Promise<Scope<B, M[number]>>;
}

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
export interface Luqu<B extends Bindings = NoBindings> extends Running<B>, LuquInspection, LuquTesting<Luqu<B>> {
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
    use<const O extends Record<string, Record<string, string>>>(importer: Importer<O>): Luqu<B & {
        readonly [K in keyof O & string]: ResourceBinding<O[K]>;
    }>;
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
    bind<const Name extends string, R extends Resource>(name: Name, definition: R | ((handles: Handles<B>) => R), options?: BindingOptions): Luqu<B & {
        readonly [K in Name]: ResourceBinding<OutputsOf<R>>;
    }>;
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
    bind<const Name extends string, R extends Resource<{
        readonly url: string;
    }>, C extends HttpContract>(name: Name, definition: R | ((handles: Handles<B>) => R), options: BindingOptions & {
        readonly contract: C;
    }): Luqu<B & {
        readonly [K in Name]: ClientBinding<OutputsOf<R>, HttpClient<C>>;
    }>;
    /**
     * Declares a service using a generated contract.
     * @param name - Unique binding name.
     * @param definition - Resource or resource factory.
     * @param options - Generated contract and optional source and deadline.
     * @returns A project whose binding includes the generated client.
     * @throws If the name is already bound.
     */
    bind<const Name extends string, R extends Resource<{
        readonly url: string;
    }>, Client>(name: Name, definition: R | ((handles: Handles<B>) => R), options: BindingOptions & {
        readonly contract: Generated<Client>;
    }): Luqu<B & {
        readonly [K in Name]: ClientBinding<OutputsOf<R>, Client>;
    }>;
    bind<const Name extends string, R extends Resource, Client, const S extends 'test' | undefined = undefined>(name: Name, definition: R | ((handles: Handles<B>) => R), options: FactoryBindingOptions<Client> & {
        readonly clientScope?: S;
    }): Luqu<B & {
        readonly [K in Name]: ClientBinding<OutputsOf<R>, Client> & (S extends 'test' ? {
            readonly clientScope: 'test';
        } : unknown);
    }>;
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
    bind<const Name extends string, R extends Resource, const S extends DatabaseSchema>(name: Name, definition: R | ((handles: Handles<B>) => R), options: BindingOptions & {
        readonly schema: S;
    }): Luqu<B & {
        readonly [K in Name]: ClientBinding<OutputsOf<R>, RelationalClient<S>>;
    }>;
    /** Declares a key-value store whose `KeyValueClient` the test receives: `{ url, client }`. */
    bind<const Name extends string, R extends Resource>(name: Name, definition: R | ((handles: Handles<B>) => R), options: BindingOptions & {
        readonly store: true;
    }): Luqu<B & {
        readonly [K in Name]: ClientBinding<OutputsOf<R>, KeyValueClient>;
    }>;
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
    value<const Name extends string, const S extends ScopeKind, const Needs extends readonly (keyof Values<B, S> & string)[], V>(name: Name, factory: (values: Pick<Values<B, S>, Needs[number] & keyof Values<B, S>>) => V | Promise<V>, options: ValueOptions<S, Needs, Awaited<V>>): Luqu<B & {
        readonly [K in Name]: ValueBinding<Awaited<V>, S>;
    }>;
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
    include<const P extends string, O extends Bindings>(prefix: P, project: Luqu<O>): Luqu<B & {
        readonly [K in keyof O & string as `${P}-${K}`]: O[K];
    }>;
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
    with(overrides: Overrides<B>, options?: {
        readonly plugins?: readonly Plugin[];
    }): Luqu<B>;
}

export type WebBindingMetadata = {
    readonly command: readonly string[];
    readonly cwd: string;
    readonly port: number;
    readonly driver: 'playwright' | 'puppeteer';
    /** Tests whether text contains an explicitly configured service environment value. */
    readonly containsProtected: (text: string) => boolean;
};

/** Declares one test in a runner: its name, the runner's own options and its body. */
export type RunnerTest<O extends object> = (name: string, options: O, fn: () => unknown) => unknown;

/**
 * What Luqu needs from a test runner. Vitest, `node:test` and others implement it with a few lines;
 * Luqu never imports any of them.
 *
 * @typeParam O - The runner's own per-test options (timeouts, retries...), passed through untouched.
 * @remarks `afterAll` must be per test file. Scopes are opened by the first test that runs, never in
 * a hook, because a runner may run hooks before the file has declared its tests (`node:test` does).
 * `outputs` returns what `luqu test` handed to this process.
 */
export interface Runner<O extends object = object> {
    /** Declares a test; `skip` and `only` declare a skipped or focused one. */
    readonly test: RunnerTest<O> & {
        readonly skip: RunnerTest<O>;
        readonly only: RunnerTest<O>;
    };
    /** Runs `fn` once after the last test of the file. */
    afterAll(fn: () => unknown): unknown;
    /** The outputs of the resources `luqu test` acquired; `undefined` outside `luqu test`. */
    outputs(): SessionOutputs | undefined;
}

/** Options of a test declared through {@link LuquTest}: the runner's own, plus the bindings it uses. */
export type LuquTestOptions<N extends readonly string[], O extends object> = O & {
    /** The bindings the test receives, and what they need. Only these are opened. */
    readonly needs: N;
};

/** Declares one test; the callback receives the bindings listed in `needs`, typed. */
export interface LuquRegister<B extends Bindings, O extends object> {
    <const N extends readonly Names<B>[]>(name: string, options: LuquTestOptions<N, O>, fn: (values: Selected<B, N[number]>) => unknown): void;
    /** Infer the callback bindings with `luqu test`, or use the standalone `use` helper. */
    (name: string, fn: (values: TestBindings<B>) => unknown): void;
}

/** `test` of a project: declare tests that use its bindings. `skip` and `only` work as in the runner. */
export interface LuquTest<B extends Bindings, O extends object> extends LuquRegister<B, O> {
    readonly skip: LuquRegister<B, O>;
    readonly only: LuquRegister<B, O>;
}
````

## Referenced, not exported

````text
declare const service: Schema.Struct<{
    readonly definitions: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly operations: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly method: Schema.Literals<readonly ["GET", "POST", "PUT", "PATCH", "DELETE"]>;
        readonly path: Schema.String;
        readonly params: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly name: Schema.String;
            readonly schema: Schema.String;
        }>>>;
        readonly query: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly name: Schema.String;
            readonly required: Schema.Boolean;
            readonly schema: Schema.String;
        }>>>;
        readonly headers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly name: Schema.String;
            readonly required: Schema.Boolean;
            readonly schema: Schema.String;
        }>>>;
        readonly body: Schema.optionalKey<Schema.Struct<{
            readonly required: Schema.Boolean;
            readonly schema: Schema.String;
        }>>;
        readonly responses: Schema.$Array<Schema.Struct<{
            readonly status: Schema.Number;
            readonly schema: Schema.optionalKey<Schema.String>;
        }>>;
    }>>;
}>;

export type ManifestService = typeof service.Type;

declare const generatedBrand: unique symbol;

export type ServiceSource = {
    readonly [K in keyof LuquSources]: {
        readonly kind: K;
    } & LuquSources[K];
}[keyof LuquSources];

/** Scopes whose values a binding of scope `S` may use: its own and the longer-lived ones. */
type Visible<S extends ScopeKind> = S extends 'session' ? 'session' : S extends 'suite' ? 'session' | 'suite' : ScopeKind;

/** The outputs a resource exposes. */
export type OutputsOf<R> = R extends Resource<infer O> ? O : never;

/** What `Scope.close` accepts. */
export interface CloseOptions {
    /** The code that used the scope failed: bindings declared with `keep: 'on-failure'` keep their data. */
    readonly failed?: boolean;
    /** What to call the failed test in the report of what was kept. */
    readonly name?: string;
}

/** What `Luqu.with` accepts: a new definition for any name already bound. */
export type Overrides<B extends Bindings> = {
    readonly [K in Names<B>]?: B[K] extends ResourceBinding<Record<string, string>> ? Resource | ((handles: Handles<B>) => Resource) : (values: Values<B>) => unknown;
};

declare const none: unique symbol;

/** The bindings of a project that has bound nothing yet. */
export type NoBindings = {
    readonly [none]: never;
};

type SourceOptions = {
    readonly source?: ServiceSource;
    readonly openapi?: never;
} | {
    readonly source: ServiceSource;
    readonly openapi?: string;
};

/** What a binding can set next to its definition: a source, a deadline, isolation, a fresh instance per scope and keeping. */
export type BindingOptions = SourceOptions & {
    readonly timeoutMs?: number;
    readonly isolate?: IsolationScope;
    readonly fresh?: IsolationScope;
    readonly keep?: 'on-failure';
};

export type SourceBinding = {
    readonly source: ServiceSource;
    readonly openapi?: string;
};

export interface LuquInspection {
    /** Returns the discovery sources declared on resource bindings. */
    sources(): Readonly<Record<string, SourceBinding>>;
    /** Returns the generation capabilities contributed by configured resources and importers. */
    generators(): readonly GeneratorCapability[];
    /**
     * Returns safe, explicit execution metadata for a direct web service binding, without building
     * resource factories or exposing environment values.
     */
    webBinding(name: string): WebBindingMetadata | undefined;
}

export type FactoryBindingOptions<Client> = BindingOptions & {
    readonly client: ClientFactory<Client>;
    readonly clientScope?: 'test';
    readonly contract?: never;
    readonly schema?: never;
    readonly store?: never;
};

export interface LuquTesting<Description> {
    /** Reads the configuration of this project's managed test runner. */
    testing(): {
        readonly inferNeeds: boolean;
    };
    /** Configures static inference of test dependencies in the managed runner. */
    testing(options: {
        readonly inferNeeds: boolean;
    }): Description;
}

interface UseBindings<B extends Bindings> {
    <N extends Names<B>>(name: N): Promise<Selected<B, N>[N]>;
    <const N extends readonly Names<B>[]>(names: N): Promise<{
        [I in keyof N]: Selected<B, N[I]>[N[I]];
    }>;
}

type TestBindings<B extends Bindings> = Omit<Selected<B, Names<B>>, 'use'> & {
    readonly use: UseBindings<B>;
};

/**
 * What a `Luqu` offers once it is described: start it, acquire its resources for other processes,
 * open scopes, connect it to a test runner or read the schema of a database.
 *
 * @typeParam B - The bindings declared so far; see `Luqu`.
 */
export interface Running<B extends Bindings> {
    /**
     * Acquires the named bindings and everything they need, opens the session, suite and test scopes
     * at once, and returns the values.
     *
     * It is the shortest way to use a project from any runner. Release happens when the result is
     * disposed (`await using`), in reverse order of acquisition, even if the test failed.
     *
     * @param names - What to start. Only these, and what they need, are acquired.
     * @param options - Cancellation.
     * @returns The requested values by name, plus `[Symbol.asyncDispose]`.
     * @throws If a name is not bound, or a resource fails to start (a `ResourceError` whose `id` and
     * `phase` say which and when; what had started is released first). A failure of a service after
     * `start` returned is reported when the result is disposed.
     * @example
     * ```ts
     * test('creates a user', async () => {
     *   await using env = await lq.start(['api', 'db']);
     *   await fetch(`${env.api.url}/users`, { method: 'POST' });
     * });
     * ```
     */
    start<const N extends readonly Names<B>[]>(names: N, options?: StartOptions): Promise<Selected<B, N[number]> & AsyncDisposable>;
    /**
     * Acquires shared resources for a process that runs tests elsewhere.
     *
     * Pass the `outputs` to the workers, which attach with `session(names, { outputs })`. Each worker
     * starts its own dependents of isolated bindings in the corresponding suite or test scope.
     *
     * @param names - Bindings to acquire, with what they need; every resource when omitted.
     * @param options - Cancellation.
     * @returns The outputs to hand over, and `close()` (or `await using`) to release.
     * @throws Like `Luqu.start`.
     * @example
     * ```ts
     * await using host = await lq.host();
     * await runTests({ provide: { outputs: host.outputs } });
     * ```
     */
    host(names?: readonly Names<B>[], options?: Pick<StartOptions, 'signal' | 'onProgress'>): Promise<Host>;
    /**
     * Opens the longest-lived scope: acquires the resources `names` need and builds their session
     * values. Open shorter-lived scopes inside it with `SessionScope.suite` and `.test`.
     *
     * It is what a test-runner integration uses: one session per run, a suite scope per file, a test
     * scope per test.
     *
     * @param names - The bindings to open. Include everything any test inside will ask for.
     * @param options - Cancellation, and `outputs` to attach to resources a `Luqu.host` already
     * acquired instead of acquiring them.
     * @returns The session scope. Close it (or `await using`) to release everything.
     * @throws Like `Luqu.start`.
     * @example
     * ```ts
     * await using session = await lq.session(['db', 'users']);
     * const suite = await session.suite(['db', 'users']);
     * const test = await suite.test(['users']);
     * await test.close();
     * ```
     */
    session<const N extends readonly Names<B>[]>(names: N, options?: StartOptions): Promise<SessionScope<B, N[number]>>;
    /**
     * Connects the project to a test runner and returns its `test` function.
     *
     * @typeParam O - The runner's own per-test options, which `test` accepts next to `needs`.
     * @param runner - The runner: `vitest` from `luqu/vitest`, or your own {@link Runner}.
     * @returns A `test` function; each test receives the bindings listed in its `needs`, typed.
     * @throws When a test runs outside `luqu test`: the resources would not exist.
     * @remarks `luqu test` acquires the resources once; each file opens its own suite scope and each
     * test its own test scope, closed when it ends. The callback receives the bindings, not the
     * runner's context. Concurrent tests are not offered.
     * @example
     * ```ts
     * export const test = lq.test(vitest);
     * test('creates a user', { needs: ['api', 'db'] }, async ({ api }) => {});
     * ```
     */
    test<O extends object>(runner: Runner<O>): LuquTest<B, O>;
    /**
     * Reads the schema of a database resource and writes it as `<dir>/<name>/schema.ts`.
     *
     * Starts the resource, runs its migration, reads its catalog and releases it; compilation never does.
     *
     * @param name - A bound resource that offers a schema, such as `postgres({ migrate })`.
     * @param options - Where to write, `check` to only compare, and cancellation.
     * @returns The file, the schema, and `stale` when `check` found the file missing or different.
     * @throws If the binding offers no schema, the migration fails, or the resource fails to start.
     * @example
     * ```ts
     * const { stale } = await lq.introspect('db', { dir: '.luqu', check: true });
     * ```
     */
    introspect(name: Names<B>, options: IntrospectOptions): Promise<IntrospectResult>;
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
````
