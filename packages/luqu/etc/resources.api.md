# Public API: luqu/resources

<!-- Changes require maintainer review. -->

## Exports

````text
/** MySQL as a {@link RelationalDriver}: connects with `mysql2` and reads `information_schema`. */
export declare const mysqlDriver: RelationalDriver;

/**
 * Gives each test or test file its own MySQL database, copied from a template that Luqu migrates
 * once per session; see `Resource.isolation`.
 *
 * @param command - The migration command to run on the template, if the project declared one.
 * @returns The isolation port of a MySQL resource.
 * @remarks Needs MySQL 8 or later and an account that may create databases.
 */
export declare const mysqlIsolation: (command?: readonly string[]) => Isolation;

/** PostgreSQL as a {@link RelationalDriver}: connects with `pg` and reads `information_schema`. */
export declare const postgresDriver: RelationalDriver;

/**
 * Gives each test or test file its own PostgreSQL database, copied from a template that Luqu
 * migrates once per session; see `Resource.isolation`.
 *
 * @param command - The migration command to run on the template, if the project declared one.
 * @returns The isolation port of a PostgreSQL resource.
 * @remarks Needs PostgreSQL 13 or later and a role that may create databases.
 */
export declare const postgresIsolation: (command?: readonly string[]) => Isolation;

/**
 * The key-value driver of the Redis protocol (RESP), so it serves Redis, Valkey, Dragonfly and KeyDB.
 *
 * Loads `ioredis` on use. It only uses commands those servers share.
 *
 * @example
 * ```ts
 * await using client = await keyValueClient(redisDriver, { url: 'redis://127.0.0.1:6379' });
 * ```
 */
export declare const redisDriver: import("../../../index.js").KeyValueDriver;

/** Daemon connection for the `api` transport. Without options the adapter honors DOCKER_HOST and the default socket. */
export interface ContainerConnection {
    /** Unix socket or named pipe of the daemon; use instead of `host`. */
    readonly socketPath?: string;
    /** Hostname of a remote daemon. */
    readonly host?: string;
    /** Port of a remote daemon. */
    readonly port?: number;
    /** Scheme for a remote daemon. */
    readonly protocol?: 'http' | 'https';
}

/**
 * The container platform capability backed by Docker.
 *
 * Register it with `luqu.use(docker())`, or pass it as `capabilities.containers` to `withSession`.
 * Nothing is loaded or contacted until the first container is started.
 *
 * @param options - How to talk to Docker: `via: 'cli'` (default) runs the `docker` binary and uses
 * your `docker login` credentials; `via: 'api'` uses the Engine API and loads `dockerode` on use.
 * `reaper: false` turns off the reaper described below.
 * @returns A {@link ContainerPlugin}: a container runtime that `luqu.use` recognizes.
 * @throws If `via` names a transport that does not exist. The first container start rejects if the
 * reaper cannot start, usually because the Docker socket cannot be mounted.
 * @remarks The first container start also starts a small reaper container (`testcontainers/ryuk`,
 * with the Docker socket mounted) and registers this process with it. If the process ends for any
 * reason, `kill -9` included, the reaper removes every container this engine started, within
 * seconds. Use `reaper: false` where the socket cannot be mounted: only a clean exit then
 * releases the containers.
 * @example
 * ```ts
 * const lq = luqu.use(docker());                                   // CLI, no extra dependency
 * const viaApi = luqu.use(docker({ via: 'api', connection: { socketPath: '/var/run/docker.sock' } }));
 * ```
 */
export declare function docker(options?: DockerOptions): ContainerPlugin;

/** `via` chooses how Luqu talks to Docker; the platform is always Docker. */
export type DockerOptions = CliOptions | ApiOptions;

/**
 * The container platform capability backed by the Testcontainers library.
 *
 * Register it with `luqu.use(testcontainers())`. It is a container engine of its own, next to
 * `docker()`: it loads `testcontainers` on the first operation, so
 * importing this package loads nothing and starting nothing happens until a resource asks.
 *
 * @returns A {@link ContainerPlugin}: a container runtime that `luqu.use` recognizes.
 * @throws At the first operation, if the Luqu installation is missing `testcontainers`.
 * @remarks Ports publish on 127.0.0.1 only. The library offers no way to ask for that, so the
 * engine sets it through members of `GenericContainer` that are `protected`; the SDK version is
 * pinned and a test fails if a newer one stops honouring it. Cancelling a start waits for the
 * library to finish and then removes whatever it created, found by a label of its own.
 * @example
 * ```ts
 * const lq = luqu.use(testcontainers()).bind('db', postgres());
 * ```
 */
export declare function testcontainers(): ContainerPlugin;

/**
 * The rules every container resource must follow, as a list of violations (empty when it conforms).
 *
 * Checks that the name and default image are well formed (the image tag pinned, never `latest`), that
 * `build` is pure and works without options, that readiness is declared, that the outputs match the
 * `expose` functions and return text, and that every override of {@link ContainerOverrides} is honoured
 * with one merge rule. It starts nothing and needs no Docker.
 *
 * @param spec - The technology under test, usually the `spec` of a resource factory.
 * @returns One message per violated rule.
 * @example
 * ```ts
 * expect(checkResourceSpec(redis.spec)).toEqual([]);
 * ```
 */
export declare function checkResourceSpec<Options, const Extra extends string>(spec: ContainerResourceSpec<Options, Extra>): readonly string[];

/**
 * Options every container resource accepts next to its own; what the user passes wins over the
 * defaults of the technology.
 *
 * @remarks Only `ready.timeoutMs` can be changed: the readiness probe itself belongs to the technology.
 */
export interface ContainerOverrides {
    /** Image to run instead of the default one. */
    readonly image?: string;
    /** Image pull policy; defaults to `missing`. */
    readonly pull?: ContainerOptions['pull'];
    /** Port the server listens on inside the image, when it is not the default one. */
    readonly port?: number;
    /**
     * Host port to publish `port` on. By default a free one is chosen, which is what lets sessions
     * run in parallel; a fixed port collides when two sessions start at once.
     */
    readonly hostPort?: number;
    /** Extra environment, merged over the technology's; the user's value wins for a repeated key. */
    readonly env?: Readonly<Record<string, string | Ref>>;
    /** Replaces the command of the image (and any command the technology sets). */
    readonly command?: readonly string[];
    /** Longer or shorter wait for the server to become ready. */
    readonly ready?: {
        readonly timeoutMs?: number;
    };
}

/** What a technology contributes to its container: environment, command, readiness and outputs. */
export interface ContainerBuild<Extra extends string> {
    readonly env?: Readonly<Record<string, string>>;
    readonly command?: readonly string[];
    /** Command run on the host with DATABASE_URL before schema introspection. */
    readonly migrate?: readonly string[];
    /** Mandatory: a resource is never handed to a test before it answers. */
    readonly ready: Ready;
    /** One function per extra output, from the published address. */
    readonly expose: Readonly<Record<Extra, (address: Address) => string>>;
}

/**
 * The contract of a containerized technology: its defaults and a pure function from its own options.
 *
 * @typeParam Options - The options specific to the technology, all of them optional.
 * @typeParam Extra - Names of the extra outputs (for example `url`).
 */
export interface ContainerResourceSpec<Options, Extra extends string> {
    /** Stable lowercase name, unique in the catalog. */
    readonly name: string;
    /** Image used unless the user overrides it; its tag must be pinned, never `latest`. */
    readonly defaultImage: string;
    /** Port the server listens on inside the image, unless the user overrides it. */
    readonly defaultPort: number;
    /** Names of the extra outputs; must match the keys of `build().expose`. */
    readonly outputs: readonly Extra[];
    /** Pure and deterministic: no I/O, the same result for the same options. */
    build(options?: Options): ContainerBuild<Extra>;
    /**
     * The database technology: lets Luqu read the schema and open a typed client. Only databases a
     * resource starts offer it, so the client never reaches a borrowed database.
     */
    readonly relationalDriver?: RelationalDriver;
    /**
     * The key-value technology: lets Luqu open a typed client of the keys. Only stores a resource
     * starts offer it, so the client never reaches a borrowed store. Not combined with `relationalDriver`.
     */
    readonly keyValueDriver?: KeyValueDriver;
    /**
     * Gives each test or test file a private copy of the resource, for `bind(..., { isolate })`.
     *
     * @param migrate - The migration command of the build, run once on the template of the session.
     * @returns The isolation port of the resource.
     */
    isolation?(migrate: readonly string[] | undefined): Isolation;
}

/** The function `defineContainerResource` returns: call it to describe the resource. */
export type ContainerResourceFactory<Options, Extra extends string> = ((options?: Options & ContainerOverrides) => Resource<ContainerOutputs<Extra>>) & {
    readonly spec: ContainerResourceSpec<Options, Extra>;
};

/**
 * Turns the spec of a technology into a resource factory that also accepts {@link ContainerOverrides}.
 *
 * @typeParam Options - The options specific to the technology.
 * @typeParam Extra - Names of the extra outputs.
 * @param spec - The technology: defaults, outputs and a pure `build`.
 * @returns A function from options to a `Resource`, carrying `spec` so conformance checks can read it.
 * @throws When an output is named `host`, `port` or `address` (reserved).
 * @remarks Merge rule, one for every technology: the user's value replaces the default; `env`
 * merges key by key. Run `checkResourceSpec` on every new spec.
 * @example
 * ```ts
 * export const redis = defineContainerResource({
 *   name: 'redis',
 *   defaultImage: 'redis:7',
 *   defaultPort: 6379,
 *   outputs: ['url'],
 *   build: () => ({
 *     ready: { type: 'exec', command: ['redis-cli', 'ping'] },
 *     expose: { url: ({ host, port }) => `redis://${host}:${port}` },
 *   }),
 * });
 * luqu.bind('cache', redis({ image: 'redis:7.2', hostPort: 6380 }));
 * ```
 */
export declare function defineContainerResource<Options, const Extra extends string>(spec: ContainerResourceSpec<Options, Extra>): ContainerResourceFactory<Options, Extra>;

/**
 * A Dragonfly server in a container, ready when it answers `PING`.
 *
 * Needs the `containers` capability. It speaks the Redis protocol, so it takes the same options and
 * the same client as `redis()`.
 *
 * @param options - `password`, plus the common overrides; all optional.
 * @returns A resource with the outputs `url`, `host`, `port` and `address`.
 * @example
 * ```ts
 * const lq = luqu.use(docker()).bind('cache', dragonfly(), { store: true });
 * ```
 */
export declare const dragonfly: import("../index.js").ContainerResourceFactory<RedisOptions, "url">;

/**
 * A Redis server in a container, ready when it answers `PING`.
 *
 * Needs the `containers` capability. Nothing is persisted beyond the session.
 *
 * @param options - `password`, plus the common overrides (`image`, `port`, `hostPort`, `env`,
 * `command`, `ready`); all optional.
 * @returns A resource with the outputs `url` (the password, if any, is URL-encoded), `host`, `port` and `address`.
 * @remarks A `command` override replaces the one that sets the password. Bind it with
 * `{ store: true }` for a typed `client` of its keys.
 * @example
 * ```ts
 * const lq = luqu.use(docker()).bind('cache', redis({ password: 's3cret' }), { store: true });
 * ```
 */
export declare const redis: import("../index.js").ContainerResourceFactory<RedisOptions, "url">;

/**
 * A Valkey server in a container, ready when it answers `PING`.
 *
 * Needs the `containers` capability. It speaks the Redis protocol, so it takes the same options and
 * the same client as `redis()`.
 *
 * @param options - `password`, plus the common overrides; all optional.
 * @returns A resource with the outputs `url`, `host`, `port` and `address`.
 * @example
 * ```ts
 * const lq = luqu.use(docker()).bind('cache', valkey(), { store: true });
 * ```
 */
export declare const valkey: import("../index.js").ContainerResourceFactory<RedisOptions, "url">;

/** Options specific to MySQL. */
export interface MysqlOptions {
    /** Defaults to `app`. */
    readonly database?: string;
    /** Password of the `root` account. Defaults to `luqu`: the container only listens on 127.0.0.1 and lives for one session. */
    readonly password?: string;
    /** Command applying migrations on the host with the connection URL in `DATABASE_URL`. */
    readonly migrate?: readonly string[];
}

/**
 * A MySQL 8 server in a container, ready when it answers over TCP.
 *
 * @remarks Needs the `containers` capability. Data lives and dies with the session. The account
 * is `root`, the only one that may create the databases that `isolate` needs. Migrations run
 * during explicit introspection and on the template of an isolated binding, not when starting the
 * resource.
 *
 * @param options - Database, root password, migration command and common container overrides.
 * @returns A resource with the outputs `url` (credentials are URL-encoded), `host`, `port` and `address`.
 * @throws If container options are invalid.
 * @example
 * ```ts
 * const lq = luqu.use(docker()).bind('db', mysql({ database: 'shop' }), { isolate: 'test' });
 * ```
 */
export declare const mysql: import("../index.js").ContainerResourceFactory<MysqlOptions, "url">;

/** Options specific to PostgreSQL. */
export interface PostgresOptions {
    /** Defaults to `app`. */
    readonly database?: string;
    /** Defaults to `postgres`. */
    readonly user?: string;
    /** Defaults to `luqu`: the container only listens on 127.0.0.1 and lives for one session. */
    readonly password?: string;
    /** Command applying migrations on the host with the connection URL in `DATABASE_URL`. */
    readonly migrate?: readonly string[];
}

/**
 * A PostgreSQL server in a container, ready when it accepts TCP connections.
 *
 * @remarks Needs the `containers` capability. Data lives and dies with the session. Migrations
 * run only during explicit introspection, not when starting the resource.
 *
 * @param options - Database credentials, migration command and common container overrides.
 * @returns A resource with the outputs `url` (credentials are URL-encoded), `host`, `port` and `address`.
 * @throws If container options are invalid.
 * @example
 * ```ts
 * const lq = luqu.use(docker()).bind('db', postgres({ image: 'postgres:16', database: 'shop' }));
 * await using env = await lq.start(['db']);
 * env.db.url; // postgres://postgres:luqu@127.0.0.1:49153/shop
 * ```
 */
export declare const postgres: import("../index.js").ContainerResourceFactory<PostgresOptions, "url">;

/** Options of a server that speaks the Redis protocol (Redis, Valkey, Dragonfly). */
export interface RedisOptions {
    /** Requires this password (`--requirepass`); by default the server is open on 127.0.0.1 for one session. */
    readonly password?: string;
}
````

## Referenced, not exported

```text
/** Default: runs the `docker` binary, no dependencies. */
interface CliOptions {
    readonly via?: 'cli';
    /** Path or name of the executable; default `docker`. */
    readonly binary?: string;
    readonly reaper?: boolean;
}

/** Docker Engine API through a socket; loads `dockerode` on use. */
interface ApiOptions {
    readonly via: 'api';
    /** Where the daemon is; default is `DOCKER_HOST` or the default socket. */
    readonly connection?: ContainerConnection;
    readonly reaper?: boolean;
}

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
 * A container runtime that a project registers as the `containers` capability.
 *
 * It is still a {@link ContainerRuntime}, so it can also be used directly.
 */
export type ContainerPlugin = ContainerRuntime & {
    readonly capability: 'containers';
};

/** The options of a write. */
export interface SetOptions {
    /** The key expires after this many seconds; a whole number of at least 1. */
    readonly ttlSeconds?: number;
}

/** One open connection to a key-value store; disposing it closes the connection. */
export interface KeyValueConnection extends AsyncDisposable {
    /** The value of a key, or `undefined` when there is none. */
    get(key: string): Promise<string | undefined>;
    /** Stores a value, replacing any previous one and its lifetime. */
    set(key: string, value: string, options: SetOptions): Promise<void>;
    /** Removes a key; `true` when it existed. */
    delete(key: string): Promise<boolean>;
    /** Whether a key exists. */
    exists(key: string): Promise<boolean>;
    /** Every key that matches a glob pattern (`*` and `?`). */
    scan(pattern: string): Promise<readonly string[]>;
    /** The seconds left of a key, or `undefined` when it has no lifetime or does not exist. */
    ttl(key: string): Promise<number | undefined>;
}

/**
 * How Luqu talks to one key-value store. A technology is a value that implements this port; the
 * client imports no technology, so a driver can live outside this repository.
 */
export interface KeyValueDriver {
    /**
     * Opens a connection to a running store.
     *
     * @param outputs - The outputs of the acquired resource, such as `url`.
     * @param options - `signal` aborts the connection attempt.
     * @returns The connection; the caller disposes it.
     * @throws With a message that never includes the connection URL or credentials.
     */
    connect(outputs: Readonly<Record<string, string>>, options: {
        readonly signal: AbortSignal;
    }): Promise<KeyValueConnection>;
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

/**
 * Rows of one table, in the order the statement asks for. A statement is data, not SQL: the client
 * has already checked the table, the columns and the values against the generated schema.
 */
export interface SelectStatement {
    readonly table: string;
    /** Columns that must equal a value; `null` matches `NULL`. Never holds `undefined`. */
    readonly where: Readonly<Record<string, unknown>>;
    /** Columns to order by, ascending; empty for no particular order. */
    readonly orderBy: readonly string[];
    readonly limit?: number;
}

/** How many rows of one table match. */
export interface CountStatement {
    readonly table: string;
    /** Same meaning as in {@link SelectStatement}. */
    readonly where: Readonly<Record<string, unknown>>;
}

/** One row to store; the database fills every column that `values` leaves out. */
export interface InsertStatement {
    readonly table: string;
    /** Column and value; never holds `undefined`. May be empty: the row is made of defaults. */
    readonly values: Readonly<Record<string, unknown>>;
}

/** One open connection to a database; disposing it closes the connection. */
export interface RelationalConnection extends AsyncDisposable {
    /**
     * Reads the tables, columns and primary keys of the database.
     *
     * @returns The schema as the database declares it.
     */
    catalog(): Promise<DatabaseSchema>;
    /**
     * Reads rows. Values always travel as parameters, never inside the text of a query.
     *
     * @param statement - What to read; the client has already checked it against the schema.
     * @returns The matching rows.
     */
    select(statement: SelectStatement): Promise<readonly unknown[]>;
    /**
     * Counts rows.
     *
     * @param statement - What to count; the client has already checked it against the schema.
     * @returns How many rows match.
     */
    count(statement: CountStatement): Promise<number>;
    /**
     * Stores one row.
     *
     * @param statement - What to store; the client has already checked it against the schema.
     * @returns The row as the database stored it, generated values included.
     */
    insert(statement: InsertStatement): Promise<unknown>;
}

/**
 * How Luqu talks to one database technology. A technology is a value that implements this port; the
 * client and introspection import no technology, so a driver can live outside this repository.
 */
export interface RelationalDriver {
    /**
     * Opens a connection to a running database.
     *
     * @param outputs - The outputs of the acquired resource, such as `url`.
     * @param options - `signal` aborts the connection attempt.
     * @returns The connection; the caller disposes it.
     * @throws With a message that never includes the connection URL or credentials.
     */
    connect(outputs: Readonly<Record<string, string>>, options: {
        readonly signal: AbortSignal;
    }): Promise<RelationalConnection>;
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

/** Where a published container port is reachable from the test process. */
export interface Address {
    readonly host: string;
    readonly port: number;
}

interface ContainerCommon<Extra extends string> {
    /** Image pull policy for `image`; defaults to `missing`. Not allowed with `build`. */
    readonly pull?: ContainerSpec['pull'];
    /** Container port to publish on 127.0.0.1; it becomes the `port` and `address` outputs. */
    readonly port?: number;
    /**
     * Host port for `port`; requires `port` to be set.
     *
     * @remarks Pinned ports collide when sessions run together; random ports avoid this.
     */
    readonly hostPort?: number;
    /** Environment of the container; values may be references to other resources. */
    readonly env?: Readonly<Record<string, string | Ref>>;
    /** Overrides the image command. */
    readonly command?: readonly string[];
    /** Readiness probe; defaults to TCP with a 30 second timeout. */
    readonly ready?: Ready;
    /** Extra outputs derived from the published address, such as a connection URL. */
    readonly expose?: Readonly<Record<Extra, (address: Address) => string>>;
}

/**
 * What a container resource runs: an image that exists, or one the project builds from its own
 * Dockerfile; exactly one of `image` and `build`.
 */
export type ContainerOptions<Extra extends string = string> = ContainerCommon<Extra> & ({
    /** Image reference, pulled when it is not present. */
    readonly image: string;
    readonly build?: never;
} | {
    /**
     * Builds the image from a Dockerfile before the container starts (see `BuildSpec`); a
     * relative `context` is resolved against the working directory. The build is not part of
     * the readiness timeout.
     */
    readonly build: BuildSpec;
    readonly image?: never;
});

/** The outputs of a container resource: the built-in ones plus the keys of `expose`. */
export type ContainerOutputs<Extra extends string = string> = {
    /** Where the published port is reachable. */
    readonly host: string;
    /** The published host port, as a string. */
    readonly port: string;
    /** `host:port`. */
    readonly address: string;
} & {
    readonly [K in Extra]: string;
};

/** A readiness check; HTTP accepts any 2xx unless a status is specified. */
export type Ready = {
    readonly type: 'tcp';
    readonly timeoutMs?: number;
} | {
    readonly type: 'exec';
    readonly command: readonly string[];
    readonly timeoutMs?: number;
} | {
    readonly type: 'http';
    readonly path: string;
    readonly status?: number;
    readonly timeoutMs?: number;
};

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
