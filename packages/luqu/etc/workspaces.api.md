# Public API: luqu/workspaces

<!-- Changes require maintainer review. -->

## Exports

````text
/** What Nestlet needs to start one workspace: image, command, guest port and environment. */
export type NestletWorkspace = WorkspaceOptions;

/**
 * Runs workspaces in Nestlet microVMs, through its TypeScript client.
 *
 * Install `@nestlet/client` 0.1.1 next to Luqu; it is loaded only when a workspace starts.
 *
 * @param options - A Nestlet host to launch, or the socket of one that is already running.
 * @returns A runtime for {@link workspaces}.
 */
export declare function nestlet(options: NestletClientOptions): WorkspaceRuntime<NestletWorkspace>;

/** One check of the workspace runtime contract; run it from any test framework. */
export interface WorkspaceConformanceCheck {
    readonly name: string;
    run(): Promise<void>;
}

/** What the runtime needs to start a workspace that stays up until released. */
export interface WorkspaceConformanceOptions<Spec> {
    readonly spec: Spec;
}

/**
 * The checks every {@link WorkspaceRuntime} must pass; a runtime is accepted when it does.
 *
 * @param runtime - The runtime under test, connected to a real or faithful environment.
 * @param options - A specification that starts a long-running workspace.
 * @returns Checks to register with the test framework you use.
 * @example
 * ```ts
 * for (const check of runWorkspaceRuntimeConformance(runtime, { spec }))
 *   it(check.name, () => check.run());
 * ```
 */
export declare function runWorkspaceRuntimeConformance<Spec>(runtime: WorkspaceRuntime<Spec>, options: WorkspaceConformanceOptions<Spec>): readonly WorkspaceConformanceCheck[];

/** Loopback address through which a running workspace serves HTTP to the host. */
export interface WorkspaceEndpoint {
    readonly host: '127.0.0.1';
    readonly port: number;
}

/** One running workspace, owned by the Luqu resource that acquired it. */
export interface WorkspaceInstance {
    /** Rejects if the workspace dies after it was acquired; it never resolves. */
    readonly failed: Promise<never>;
    /** Resolves with the forwarded endpoint. It does not wait for the application inside. */
    ready(options: {
        readonly signal: AbortSignal;
    }): Promise<WorkspaceEndpoint>;
    /** Stops and removes the workspace; rejects if removal could not be confirmed. */
    release(): Promise<void>;
}

/** A live link to a runtime, shared by every workspace of one Luqu session. */
export interface WorkspaceConnection<Spec> {
    /** Starts one workspace; it must be released even if the signal aborts afterwards. */
    acquire(spec: Spec, options: {
        readonly signal: AbortSignal;
    }): Promise<WorkspaceInstance>;
    /** Closes the link once no workspace of the session needs it. */
    close(): Promise<void>;
}

/**
 * Where workspaces run: a microVM host, a sandbox service, a container platform.
 *
 * @typeParam Spec - What the runtime needs to start one workspace.
 */
export interface WorkspaceRuntime<Spec> {
    /** Human-readable runtime name, such as `nestlet`. */
    readonly kind: string;
    /** Opens a connection; Luqu calls it once per session and shares the result. */
    connect(): Promise<WorkspaceConnection<Spec>>;
}

/** Options common to every runtime. */
export interface WorkspaceHttpOptions {
    /** HTTP path that must answer 2xx before the `url` output is published; defaults to `/`. */
    readonly readyPath?: string;
    /** Maximum time in milliseconds to acquire and become ready; defaults to 30 000. */
    readonly timeoutMs?: number;
}

/** The static configuration a workspace resource carries. */
export interface WorkspaceConfig<Spec> {
    readonly spec: Spec;
    readonly readyPath: string;
    readonly timeoutMs: number;
}

/** Declares workspaces for one runtime; each call is one HTTP service, exposed as its `url`. */
export type WorkspaceFactory<Spec> = (spec: Spec, options?: WorkspaceHttpOptions) => Resource<{
    url: string;
}, WorkspaceConfig<Spec>>;

/**
 * Hosts HTTP services in the workspaces of one runtime.
 *
 * Luqu opens one connection per session, shares it between that session's workspaces and closes
 * it after the last release. Each workspace publishes `url` once its `readyPath` answers 2xx.
 *
 * @param runtime - Where the workspaces run; bring your own to add another environment.
 * @returns A factory whose results bind like any other resource.
 * @example
 * ```ts
 * const sandbox = workspaces(nestlet({ host }));
 * export default luqu.bind('api', sandbox({ imageId: 'http', argv: ['/app'], guestTcpPort: 8080 }, { readyPath: '/health' }));
 * ```
 */
export declare function workspaces<Spec>(runtime: WorkspaceRuntime<Spec>): WorkspaceFactory<Spec>;
````

## Referenced, not exported

```text
/** Where an image comes from when the project builds it instead of pulling it. */
export interface BuildSpec {
    /** Directory sent to the builder; the Dockerfile and what it copies are inside it. */
    readonly context: string;
    /** Dockerfile path, relative to `context`; defaults to `Dockerfile`. */
    readonly dockerfile?: string;
    /** Stage of a multi-stage Dockerfile to build; defaults to the last one. */
    readonly target?: string;
    /** Build arguments (`ARG`). */
    readonly args?: Readonly<Record<string, string>>;
}

/** How a build runs. */
export interface BuildOptions {
    /** Cancels the build. */
    readonly signal: AbortSignal;
    /** Called with each line the builder prints while it works (steps, output of commands). */
    readonly onProgress?: (line: string) => void;
}

/** What to run: one container, described independently of the platform that runs it. */
export interface ContainerSpec {
    readonly image: string;
    /** Pull only when missing (default), always, or never. */
    readonly pull?: 'missing' | 'always' | 'never';
    /** Environment variables. They often hold secrets: adapters never put them in errors. */
    readonly env?: Readonly<Record<string, string>>;
    /** Container ports to publish on 127.0.0.1, randomly unless specified in `hostPorts`. */
    readonly ports: readonly number[];
    /**
     * Host ports keyed by container port.
     *
     * @remarks Pinned ports collide when sessions run together; random ports avoid this.
     */
    readonly hostPorts?: Readonly<Record<number, number>>;
    /** Overrides the image command. */
    readonly command?: readonly string[];
    /** Paths of the host to mount, keyed by host path, with the path each gets inside the container. */
    readonly binds?: Readonly<Record<string, string>>;
    /** Removes the container as soon as it exits, which is what lets a short-lived helper leave nothing behind. */
    readonly autoRemove?: boolean;
    /** Labels set on the container; they let leftovers be found and removed later. */
    readonly labels: Readonly<Record<string, string>>;
}

/** A started container. */
export interface RunningContainer {
    readonly id: string;
    /** Where published ports are reachable from the test process. */
    readonly host: string;
    /** Container port to the host port it was published on. */
    readonly ports: Readonly<Record<number, number>>;
    /** Runs a command inside the container and waits for it. */
    exec(command: readonly string[], options: {
        readonly signal: AbortSignal;
    }): Promise<{
        exitCode: number;
        stdout: string;
    }>;
    /** Everything the container wrote to stdout and stderr so far. */
    logs(): Promise<string>;
    /** Stops and removes the container. Removing a container that is already gone succeeds. */
    remove(options: {
        readonly signal: AbortSignal;
    }): Promise<void>;
}

/** The port every container platform implements; resources only ever see this. */
export interface ContainerRuntime {
    /**
     * Pulls the image if needed, then creates and starts a container.
     *
     * @param spec - What to run.
     * @param options - `signal`: aborting it cancels the start and removes whatever was created.
     * @returns The running container.
     * @throws If the container cannot be started; the container is removed first.
     */
    run(spec: ContainerSpec, options: {
        readonly signal: AbortSignal;
    }): Promise<RunningContainer>;
    /**
     * Builds the image of a Dockerfile and returns the reference to run. The reference is the same
     * for the same options (see `imageTag`), so a build whose context did not change is cached.
     *
     * @throws With the end of the builder's output when the build fails.
     */
    build(spec: BuildSpec, options: BuildOptions): Promise<string>;
    /** Lists container IDs matching the exact label, including stopped containers. */
    listByLabel(label: {
        readonly key: string;
        readonly value: string;
    }): Promise<readonly string[]>;
    /** Lists the containers that carry the label `key`, stopped ones included, with its value on each. */
    list(key: string): Promise<readonly {
        readonly id: string;
        readonly value: string;
    }[]>;
    /** Removes the containers by id; one that is already gone is not an error. */
    removeAll(ids: readonly string[], options: {
        readonly signal: AbortSignal;
    }): Promise<void>;
}

/**
 * Typed access to the rows of a database, generated from its schema. For assertions on persisted
 * state and for inserting fixtures; there is no update or delete.
 *
 * @typeParam S - The generated `schema`, so table names, keys, filters and rows are checked.
 * @remarks Disposing it (`await using`, or the scope that built it) closes its connection.
 */
export interface RelationalClient<S extends DatabaseSchema> extends AsyncDisposable {
    /**
     * One row by primary key.
     *
     * @param table - A table of the schema; it needs a primary key.
     * @param key - The key value, or an object of the key columns when the key has several.
     * @returns The row, or `undefined` when none has that key.
     * @throws If the table has no primary key, or the row does not match the schema (stale `schema.ts`).
     */
    get<const T extends keyof S & string>(table: T, key: Key<S[T]>): Promise<Row<S[T]> | undefined>;
    /**
     * The rows whose columns equal the filter, ordered by primary key.
     *
     * @param table - A table of the schema.
     * @param where - Equality filter; every row when omitted.
     * @returns The rows.
     * @throws If a row does not match the schema (stale `schema.ts`).
     */
    find<const T extends keyof S & string>(table: T, where?: Where<S[T]>): Promise<readonly Row<S[T]>[]>;
    /**
     * How many rows equal the filter.
     *
     * @param table - A table of the schema.
     * @param where - Equality filter; every row when omitted.
     * @returns The count.
     */
    count<const T extends keyof S & string>(table: T, where?: Where<S[T]>): Promise<number>;
    /**
     * Inserts one row and returns it as stored, with the values the database generated.
     *
     * @param table - A table of the schema.
     * @param values - The columns to set; the database fills defaults and identities for the rest.
     * @returns The stored row.
     * @throws If a column is unknown or always generated, or the database rejects the row (constraint).
     * @remarks Only resources that Luqu itself starts offer a client, so fixtures are never written to
     * a borrowed database.
     */
    insert<const T extends keyof S & string>(table: T, values: Insert<S[T]>): Promise<Row<S[T]>>;
}

/**
 * How a resource tells its schema, for `Luqu.introspect`. Only resources that hold structured data
 * (databases) offer it.
 */
export interface SchemaSource {
    /**
     * Command that brings the database to its current schema, run on this machine with the
     * connection URL in `DATABASE_URL`, after the resource is ready and before it is read.
     */
    readonly migrate?: readonly string[];
    /**
     * Reads the schema of the running resource.
     *
     * @param outputs - The outputs of the acquired resource, such as `url`.
     * @param options - `signal` aborts when the run is cancelled.
     * @returns The tables with their columns and primary keys.
     */
    introspect(outputs: Readonly<Record<string, string>>, options: {
        readonly signal: AbortSignal;
    }): Promise<DatabaseSchema>;
    /**
     * Opens read access to the running resource, typed by its generated schema; see `Luqu.bind` with `schema`.
     *
     * @param outputs - The outputs of the acquired resource, such as `url`.
     * @param schema - The generated `schema`, which names the tables, columns and keys to read.
     * @returns The client; the scope that holds it disposes it.
     */
    client?<S extends DatabaseSchema>(outputs: Readonly<Record<string, string>>, schema: S): Promise<RelationalClient<S>>;
}

/**
 * Typed access to the keys of a key-value store, for assertions and fixtures. It offers no command
 * outside this list, no schema and no pipeline.
 *
 * @remarks Disposing it (`await using`, or the scope that built it) closes its connection. Only
 * resources that Luqu itself starts offer one, so a borrowed store is never written.
 */
export interface KeyValueClient extends AsyncDisposable {
    /**
     * The value of a key.
     *
     * @param key - A non-empty string.
     * @returns The value, or `undefined` when there is none.
     */
    get(key: string): Promise<string | undefined>;
    /**
     * Stores a value, replacing any previous one and its lifetime.
     *
     * @param key - A non-empty string.
     * @param value - A string.
     * @param options - `ttlSeconds` makes the key expire; a whole number of at least 1.
     */
    set(key: string, value: string, options?: {
        readonly ttlSeconds?: number;
    }): Promise<void>;
    /**
     * Removes a key.
     *
     * @param key - A non-empty string.
     * @returns `true` when the key existed.
     */
    delete(key: string): Promise<boolean>;
    /**
     * Whether a key exists.
     *
     * @param key - A non-empty string.
     */
    exists(key: string): Promise<boolean>;
    /**
     * How many keys match a glob pattern.
     *
     * @param pattern - `*` and `?` wildcards; every key when omitted.
     */
    count(pattern?: string): Promise<number>;
}

/** How a resource that holds keys offers its {@link KeyValueClient}. */
export interface KeyValueSource {
    /**
     * Opens access to the running resource; see `Luqu.bind` with `store`.
     *
     * @param outputs - The outputs of the acquired resource, such as `url`.
     * @returns The client; the scope that holds it disposes it.
     */
    client(outputs: Readonly<Record<string, string>>): Promise<KeyValueClient>;
}

/** The kinds of value a column holds in TypeScript, whatever its database type is. */
export type ColumnType = 'string' | 'number' | 'boolean' | 'json' | 'date' | 'bytes';

/** One column of a table. */
export interface ColumnSchema {
    readonly type: ColumnType;
    /** Whether the column accepts `NULL`, so its value is `T | null`. */
    readonly nullable: boolean;
    /** The database fills the column when an insert omits it (default, serial, identity). */
    readonly default?: boolean;
    /** The database always computes the column (generated expression, `GENERATED ALWAYS` identity): inserts cannot set it. */
    readonly generated?: boolean;
}

/** One table: its columns by name and the columns of its primary key, in key order. */
export interface TableSchema {
    readonly columns: Readonly<Record<string, ColumnSchema>>;
    readonly primaryKey: readonly string[];
}

/** The tables of a database by name; what introspection reads and generation writes. */
export type DatabaseSchema = Readonly<Record<string, TableSchema>>;

type ValueOf<C extends ColumnSchema> = {
    string: string;
    number: number;
    boolean: boolean;
    json: unknown;
    date: Date;
    bytes: Uint8Array;
}[C['type']];

/**
 * The row type of a table: one property per column, `null` where the column is nullable.
 *
 * @typeParam T - A table of a {@link DatabaseSchema}, usually `typeof schema.users` of a generated file.
 */
export type Row<T extends TableSchema> = {
    readonly [K in keyof T['columns']]: T['columns'][K]['nullable'] extends true ? ValueOf<T['columns'][K]> | null : ValueOf<T['columns'][K]>;
};

type InsertMode<C extends ColumnSchema> = C extends {
    readonly generated: true;
} ? 'never' : C extends {
    readonly default: true;
} | {
    readonly nullable: true;
} ? 'optional' : 'required';

/**
 * The values of an insert: columns that need one are required; nullable columns and columns with a
 * database default may be omitted; columns the database always generates are not accepted.
 */
export type Insert<T extends TableSchema> = {
    readonly [K in keyof T['columns'] as InsertMode<T['columns'][K]> extends 'required' ? K : never]: Row<T>[K];
} & {
    readonly [K in keyof T['columns'] as InsertMode<T['columns'][K]> extends 'optional' ? K : never]?: Row<T>[K];
};

type Comparable = 'string' | 'number' | 'boolean' | 'date';

/**
 * Equality filter of a table: columns and the value each must have (`null` matches `NULL`).
 * `json` and `bytes` columns cannot be compared and are not offered.
 */
export type Where<T extends TableSchema> = {
    readonly [K in keyof T['columns'] as T['columns'][K]['type'] extends Comparable ? K : never]?: Row<T>[K & keyof Row<T>];
};

/** The primary key of a table: the value of a single-column key, or an object of its columns. */
export type Key<T extends TableSchema> = T['primaryKey'] extends readonly [infer K] ? K extends keyof Row<T> ? Row<T>[K] : never : Pick<Row<T>, T['primaryKey'][number] & keyof Row<T>>;

/**
 * Platform services a provider may ask the session for.
 *
 * @remarks A missing capability is reported by the provider that needs it, with a message that says
 * what to register; it is never replaced by a no-op.
 */
export interface Capabilities {
    /** Where containers run, for example the result of `docker()` from `luqu/resources`. */
    readonly containers?: ContainerRuntime;
}

/** What a provider receives when the session acquires one resource. */
export interface AcquireContext {
    /** The key the resource has in the environment. */
    readonly id: string;
    /** Unique id of the running session; useful to label what the provider creates. */
    readonly session: string;
    /** Aborts when the session is cancelled or another resource failed; stop long work when it does. */
    readonly signal: AbortSignal;
    readonly capabilities: Capabilities;
    /** Tells the session what the provider is doing; `detail` marks output of a step; never throws. */
    report(message: string, detail?: 'detail'): void;
}

/**
 * A resource that has been acquired and is, or soon will be, usable.
 *
 * @typeParam Outputs - The named string values the resource exposes to dependents and to the test.
 */
export interface Lease<Outputs extends Record<string, string>> {
    /** Values dependents can read through `ref`. They may be filled in until `Lease.ready` resolves. */
    readonly outputs: Outputs;
    /** Rejects if the resource dies after `acquire`; the session then aborts and releases everything. */
    readonly failed?: Promise<never>;
    /** Resolves when the resource accepts work; rejects if it does not become ready in time. */
    ready(options: {
        readonly signal: AbortSignal;
    }): Promise<void>;
    /** Stops and removes what `acquire` created. Called once, in reverse acquisition order. */
    release(options: {
        readonly signal: AbortSignal;
    }): Promise<void>;
}

/**
 * How one kind of resource is acquired.
 *
 * @typeParam Config - The static configuration the resource carries.
 * @typeParam Outputs - The outputs of the lease it produces.
 */
export interface Provider<Config, Outputs extends Record<string, string>> {
    /** Human-readable kind, such as `container` or `process`. */
    readonly kind: string;
    /** `owned` resources are released by the session; `borrowed` ones already exist and are never touched. */
    readonly ownership: 'owned' | 'borrowed';
    /** Every output name a lease may expose; `plan` rejects a reference to any other name. */
    readonly outputs: readonly string[];
    /**
     * Starts the resource.
     *
     * @param config - The resource configuration.
     * @param inputs - The configured inputs with every reference already resolved to its value.
     * @param context - Session facts and capabilities.
     * @remarks Errors must not include secrets: they are shown to the user verbatim.
     */
    acquire(config: Config, inputs: Readonly<Record<string, string>>, context: AcquireContext): Promise<Lease<Outputs>>;
}

/** How long a private copy of a resource lives: for one test, or for every test of one file. */
export type IsolationScope = 'suite' | 'test';

/** What a resource that can isolate itself receives when it prepares for a session. */
export interface IsolationContext {
    /** Unique id of this session; prefix whatever is created with it, so leftovers can be found. */
    readonly session: string;
    readonly signal: AbortSignal;
}

/** A private copy of a resource's outputs, owned by one scope. */
export interface Fork {
    /** The outputs the scope sees for this resource; they replace the shared ones. */
    readonly outputs: Readonly<Record<string, string>>;
    /** Removes the copy; called when the scope closes, even if a test failed. */
    release(options: {
        readonly signal: AbortSignal;
    }): Promise<void>;
    /**
     * On a copy: describes how to reach it (a connection URL, say), without any I/O. Called instead
     * of `release` when its scope failed and the binding asked for `keep`.
     */
    keep?(): string;
    /**
     * On what `prepare` returned: describes every copy that still exists, such as the ones kept
     * after a failure, so the host can list them before it releases the session.
     */
    kept?(): Promise<readonly string[]>;
}

/**
 * How a resource that holds data gives each test or file its own private copy, so the user writes
 * and maintains nothing. The resource is shared by the whole session; this port makes the copies.
 *
 * @remarks `prepare` runs once, in the process that acquires the resource; `fork` runs in the
 * process that runs the tests, from the outputs `prepare` returned, so those must be plain strings.
 */
export interface Isolation {
    /** Whether copies offer `keep`; required by `bind(..., { keep })`. */
    readonly keeps?: true;
    /**
     * Gets the resource ready to be copied, once per session, and returns the outputs every fork
     * starts from (the shared outputs plus whatever the copies need).
     *
     * @param outputs - The outputs of the acquired resource.
     * @param context - The session id and a cancellation signal.
     * @returns The outputs for forks, and `release`, which removes the preparation and any copy left.
     */
    prepare(outputs: Readonly<Record<string, string>>, context: IsolationContext): Promise<Fork>;
    /**
     * Makes one private copy.
     *
     * @param outputs - What `prepare` returned.
     * @param context - The scope the copy lives in and a cancellation signal.
     * @returns The outputs of the copy and how to remove it.
     */
    fork(outputs: Readonly<Record<string, string>>, context: {
        readonly scope: IsolationScope;
        readonly signal: AbortSignal;
    }): Promise<Fork>;
}

/**
 * The local project context a generator needs to plan and check outputs.
 * The CLI supplies the project root and effective output root; planning must not acquire resources.
 */
export interface GeneratorContext {
    readonly cwd: string;
    readonly outputRoot: string;
    readonly signal: AbortSignal;
}

/** A local, resource-free generation plan contributed by an adapter or resource. */
export interface GeneratorPlan {
    /** Project-relative paths emitted by this plan. */
    readonly outputs: readonly string[];
    /** Outputs that are missing or differ from the current local inputs. */
    readonly stale: readonly string[];
    /** A hint used when another planned generator claims one of these outputs. */
    readonly collisionHint?: string;
    write(): Promise<readonly string[]>;
}

/**
 * A generator capability exposed by an existing resource or importer. Its stable identity is used
 * only for dependency planning; it does not register a second user-maintained generator list.
 */
export interface GeneratorCapability {
    readonly id: string;
    readonly kind: string;
    /** Optional user-facing name for selecting this generator in CLI commands. */
    readonly name?: string;
    /** IDs of other generators that must write first; these are not inferred from resource refs. */
    readonly dependsOn: readonly string[];
    plan(context: GeneratorContext): Promise<GeneratorPlan>;
}

/**
 * A description of something an environment needs: an immutable value, not a running thing.
 *
 * @typeParam Outputs - The outputs dependents can reference.
 * @typeParam Config - The provider-specific configuration.
 */
export interface Resource<Outputs extends Record<string, string> = Record<string, string>, Config = unknown> {
    readonly kind: string;
    readonly provider: Provider<Config, Outputs>;
    readonly config: Config;
    /** Values handed to the provider; a {@link Ref} makes this resource depend on another one. */
    readonly inputs: Readonly<Record<string, string | Ref>>;
    /** A local generator capability; planning it must not acquire this resource. */
    readonly generator?: GeneratorCapability;
    /** Maximum time in milliseconds for acquisition and readiness; unbounded when omitted. */
    readonly timeoutMs?: number;
    /** Present on resources that hold structured data; read by `Luqu.introspect`. */
    readonly schema?: SchemaSource;
    /** Present on resources that hold keys; read by `Luqu.bind` with `store`. */
    readonly store?: KeyValueSource;
    /** Present on resources that can give each test or file a private copy of themselves. */
    readonly isolation?: Isolation;
    /** Set by `bind(..., { isolate })`: the scope that gets its own copy. */
    readonly isolate?: IsolationScope;
    /** Set by `bind(..., { fresh })`: the scope that starts its own new instance of the resource. */
    readonly fresh?: IsolationScope;
    /** Set by `bind(..., { keep })`: keep the copy of a scope that failed instead of removing it. */
    readonly keep?: 'on-failure';
}

/** A reference to an output of a resource object (see {@link ref}). */
export interface ResourceRef<K extends string = string> {
    readonly resource: {
        readonly kind: string;
    };
    readonly output: K;
    readonly type: 'luqu.ref';
}

/**
 * A reference to an output of whatever is bound under a name in the environment that is finally
 * planned, so a scoped redefinition of that name re-points every dependent.
 */
export interface BindingRef<K extends string = string> {
    readonly binding: string;
    readonly output: K;
    readonly type: 'luqu.ref';
}

/** A dependency on an output of another resource; created with {@link ref}. */
export type Ref<K extends string = string> = ResourceRef<K> | BindingRef<K>;
```
