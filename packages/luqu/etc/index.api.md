# Public API: luqu

<!-- Changes require maintainer review. -->

## Exports

````text
export type GetOperation<TParams extends StandardSchemaV1 | undefined = undefined, TResponse extends StandardSchemaV1 = StandardSchemaV1> = {
    readonly method: 'GET';
    readonly path: string;
    readonly response: TResponse;
    readonly responses?: Readonly<Record<number, StandardSchemaV1 | undefined>>;
} & (TParams extends StandardSchemaV1 ? {
    readonly params: TParams;
} : {
    readonly params?: never;
});

export type HttpContract = Readonly<Record<string, HttpOperation>>;

export declare function defineHttpContract<const TContract extends HttpContract>(contract: TContract): TContract;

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

/**
 * The image reference for a build: the same options give the same reference, so the builder's
 * layer cache applies from one session to the next.
 *
 * @param spec - The build; `context` should be an absolute path, so the reference does not depend on where Luqu runs.
 * @returns A local reference such as `luqu-build:3f2a9c0e1b7d4a58`.
 */
export declare function imageTag(spec: BuildSpec): string;

/**
 * The error of a failed build, with the end of the builder's output, which is where the failing
 * step is.
 *
 * @param tag - The reference that was being built.
 * @param output - What the builder printed.
 * @param cause - The underlying error, if there is one.
 */
export declare function buildFailure(tag: string, output: string, cause?: unknown): Error;

/**
 * The checks every {@link ContainerRuntime} must pass: labels, random and pinned ports, exec,
 * idempotent removal and leaving nothing behind when a run is aborted.
 *
 * @param runtime - The runtime under test.
 * @param options - The image to run.
 * @returns Checks to run one by one from your test runner; they need a real platform.
 * @remarks Pinned ports can collide across sessions; the default random port avoids this.
 * @example
 * ```ts
 * for (const check of runContainerConformance(docker())) it(check.name, () => check.run());
 * ```
 */
export declare function runContainerConformance(runtime: ContainerRuntime, options?: ContainerConformanceOptions): readonly ContainerConformanceCheck[];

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

/**
 * Validates requested host port mappings.
 *
 * @param spec - Container ports and requested host ports.
 * @returns Nothing when the mappings are valid.
 * @throws If a host port is invalid or its container port is not published.
 */
export declare function validateHostPorts(spec: ContainerSpec): void;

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

export interface ContainerConformanceOptions {
    /** An image that provides `httpd` and `sleep`, such as busybox; default `busybox:1.36`. */
    readonly image?: string;
}

/** One check of the conformance suite. */
export interface ContainerConformanceCheck {
    readonly name: string;
    /** Rejects when the runtime breaks the contract. */
    run(): Promise<void>;
}

/**
 * A container runtime that a project registers as the `containers` capability.
 *
 * It is still a {@link ContainerRuntime}, so it can also be used directly.
 */
export type ContainerPlugin = ContainerRuntime & {
    readonly capability: 'containers';
};

/**
 * Removes the containers that a session of a process that no longer exists left behind.
 *
 * Only containers whose `luqu.owner` label names this host and a process that is provably gone are
 * removed: never one with a live owner, another host, no label, or an owner that cannot be read.
 *
 * @param runtime - The platform to list and remove from.
 * @param options - `signal`: cancels the sweep.
 * @returns The ids of the containers it removed.
 */
export declare function reapOrphans(runtime: ContainerRuntime, options: {
    readonly signal: AbortSignal;
}): Promise<readonly string[]>;

/**
 * Opens typed access to a key-value store through its driver.
 *
 * @param driver - The technology of the store.
 * @param outputs - The outputs of the acquired resource, such as `url`.
 * @returns A connected client; disposing it closes the connection.
 * @throws If the driver cannot connect; the message is the driver's.
 * @remarks Keys, values, patterns and lifetimes are checked here, before the driver is called.
 */
export declare function keyValueClient(driver: KeyValueDriver, outputs: Readonly<Record<string, string>>): Promise<KeyValueClient>;

/** What the store under test needs. */
export interface KeyValueConformanceOptions {
    /** The outputs of the running store, such as `url`. */
    readonly outputs: Readonly<Record<string, string>>;
    /** Every key the suite touches starts with it, and the suite removes them; use one nobody else uses. */
    readonly prefix: string;
}

/** One check of the conformance suite. */
export interface KeyValueConformanceCheck {
    readonly name: string;
    /** Rejects when the driver breaks the contract. */
    run(): Promise<void>;
}

/**
 * The checks every {@link KeyValueDriver} must pass: values of any shape, missing keys, overwrite,
 * delete, pattern scans, lifetimes, a connection attempt that is already cancelled, and a
 * connection that closes twice.
 *
 * @param driver - The driver under test.
 * @param options - A running store and a key prefix the suite may use and clean.
 * @returns Checks to run one by one from your test runner; they need the store in `options`.
 * @example
 * ```ts
 * for (const check of runKeyValueDriverConformance(driver, { outputs, prefix: 'luqu:conf:' }))
 *   it(check.name, () => check.run());
 * ```
 */
export declare function runKeyValueDriverConformance(driver: KeyValueDriver, options: KeyValueConformanceOptions): readonly KeyValueConformanceCheck[];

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
 * The {@link KeyValueSource} of a resource whose store is reached through `driver`.
 *
 * @param driver - The technology of the store.
 * @returns A source for `Resource.store`.
 */
export declare function keyValueSource(driver: KeyValueDriver): KeyValueSource;

/**
 * Turns the spec of a technology into the driver the client uses.
 *
 * @typeParam Conn - The native connection of the technology.
 * @param spec - What the technology provides.
 * @returns A driver whose connections delegate to the spec and close once.
 */
export declare function defineKeyValueDriver<Conn>(spec: KeyValueDriverSpec<Conn>): KeyValueDriver;

/**
 * Everything one key-value technology provides. Luqu validates keys and options, closes each
 * connection once and owns cancellation and lifecycle, so a technology is a value of this shape and
 * nothing else.
 *
 * @typeParam Conn - The native connection of the technology.
 * @remarks `signal` is only given to `connect`: cancelling an operation in flight is done by
 * closing the connection, which every operation must therefore tolerate.
 */
export interface KeyValueDriverSpec<Conn> {
    /** Stable lowercase name of the technology, used in messages. */
    readonly name: string;
    /**
     * Opens a native connection.
     *
     * @throws With a message that never includes the connection URL or credentials.
     */
    connect(outputs: Readonly<Record<string, string>>, options: {
        readonly signal: AbortSignal;
    }): Promise<Conn>;
    /** Closes a connection once; Luqu never calls it twice. */
    close(connection: Conn): Promise<void>;
    /** The value of a key, or `undefined`. */
    get(connection: Conn, key: string): Promise<string | undefined>;
    /** Stores a value, replacing the previous one and its lifetime. */
    set(connection: Conn, key: string, value: string, options: SetOptions): Promise<void>;
    /** Removes a key; `true` when it existed. */
    delete(connection: Conn, key: string): Promise<boolean>;
    /** Whether a key exists. */
    exists(connection: Conn, key: string): Promise<boolean>;
    /** Every key matching a glob pattern. */
    scan(connection: Conn, pattern: string): Promise<readonly string[]>;
    /** The seconds left of a key, or `undefined` with no lifetime or no key. */
    ttl(connection: Conn, key: string): Promise<number | undefined>;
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
 * Opens typed access to a database through its driver.
 *
 * @typeParam S - The generated schema type.
 * @param driver - The technology of the database.
 * @param outputs - The outputs of the acquired resource, such as `url`.
 * @param schema - The generated table and column definitions.
 * @returns A connected client; disposing it closes the connection.
 * @throws If the driver cannot connect; the message is the driver's.
 * @remarks Everything that does not depend on the technology is checked here, before the driver
 * is called: tables, filter columns, keys and the shape of every row returned.
 */
export declare function relationalClient<S extends DatabaseSchema>(driver: RelationalDriver, outputs: Readonly<Record<string, string>>, schema: S): Promise<RelationalClient<S>>;

/** What the database under test must already contain. */
export interface RelationalConformanceOptions {
    /** The outputs of the running database, such as `url`. */
    readonly outputs: Readonly<Record<string, string>>;
    /** A table that exists, has a primary key and holds `rows`. */
    readonly table: string;
    /** The columns and primary key the catalog must report for `table`. */
    readonly schema: TableSchema;
    /** Every row of `table`, ordered by its first primary key column; at least two. */
    readonly rows: readonly Readonly<Record<string, unknown>>[];
}

/** One check of the conformance suite. */
export interface RelationalConformanceCheck {
    readonly name: string;
    /** Rejects when the driver breaks the contract. */
    run(): Promise<void>;
}

/**
 * The checks every {@link RelationalDriver} must pass: catalog, ordered and filtered selects, counts,
 * a connection attempt that is already cancelled, and a connection that closes twice.
 *
 * @param driver - The driver under test.
 * @param options - A running database with a known table.
 * @returns Checks to run one by one from your test runner; they need the database in `options`.
 * @example
 * ```ts
 * for (const check of runRelationalDriverConformance(driver, { outputs, table, schema, rows }))
 *   it(check.name, () => check.run());
 * ```
 */
export declare function runRelationalDriverConformance(driver: RelationalDriver, options: RelationalConformanceOptions): readonly RelationalConformanceCheck[];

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

/**
 * A statement broke an integrity rule of the database, whatever the technology; nothing was stored.
 *
 * @remarks The message names the table and the rule, never a value or the connection URL; `cause`
 * keeps the native error.
 */
export declare class ConstraintViolation extends Error {
    readonly kind: ConstraintKind;
    readonly table: string;
    readonly column: string | undefined;
    readonly code = "constraint_violation";
    /**
     * @param kind - The rule that was broken.
     * @param table - The table of the statement.
     * @param column - The column involved, when the database says which.
     * @param cause - The native error.
     */
    constructor(kind: ConstraintKind, table: string, column: string | undefined, cause: unknown);
}

/**
 * The {@link SchemaSource} of a resource whose database is reached through `driver`: reads its
 * catalog and builds its schema-aware client.
 *
 * @param driver - The technology of the database.
 * @param options - `migrate` is the command that brings the database to its current schema.
 * @returns A schema source for `Resource.schema`.
 */
export declare function relationalSchemaSource(driver: RelationalDriver, options?: {
    readonly migrate?: readonly string[];
}): SchemaSource;

/**
 * Turns the spec of a technology into the driver the client uses.
 *
 * @typeParam Conn - The native connection of the technology.
 * @param spec - What the technology provides.
 * @returns A driver whose connections build statements from the dialect and close once.
 * @remarks A broken integrity rule fails with a {@link ConstraintViolation}; every other failure
 * keeps the message of the technology.
 */
export declare function defineRelationalDriver<Conn>(spec: RelationalDriverSpec<Conn>): RelationalDriver;

/** How one SQL technology writes the parts of a statement that differ between technologies. */
export interface Dialect {
    /** Quotes an identifier (a table or column name). */
    readonly quote: (name: string) => string;
    /** Writes the placeholder of the parameter at `position`, counting from 1 (`$1`, `?`, `:1`). */
    readonly placeholder: (position: number) => string;
}

/** A parameterized query: the text never contains a value. */
export interface SqlQuery {
    readonly text: string;
    readonly values: readonly unknown[];
}

/** The kind of integrity rule a statement broke. */
export type ConstraintKind = 'unique' | 'foreignKey' | 'notNull' | 'check';

/** What a driver recognizes in a native error that reports a broken integrity rule. */
export interface ConstraintInfo {
    readonly kind: ConstraintKind;
    /** The column involved, when the database says which. */
    readonly column?: string;
}

/**
 * What a technology provides to give each test its private database. Luqu owns the rest of the
 * lifecycle: names, the migrated template, one copy per scope and the final sweep.
 */
export interface IsolationSpec<Conn> {
    /** The URL of the maintenance database of the same server and credentials. */
    adminUrl(url: string): string;
    /** The URL of another database of the same server and credentials. */
    databaseUrl(url: string, name: string): string;
    /**
     * Refuses a server that cannot isolate databases.
     *
     * @throws A `LuquError` with code `isolation_unsupported` and a message without credentials.
     */
    check(admin: Conn): Promise<void>;
    /** Creates an empty database that nobody else uses. */
    createTemplate(admin: Conn, name: string): Promise<void>;
    /** Creates `to` as a copy of `from`. */
    copy(admin: Conn, from: string, to: string): Promise<void>;
    /** Drops a database, closing whatever is connected to it; no error when it does not exist. */
    drop(admin: Conn, name: string): Promise<void>;
    /** The names of every database that starts with `prefix`. */
    list(admin: Conn, prefix: string): Promise<readonly string[]>;
}

/**
 * Everything one SQL technology provides. Luqu builds the statements from the dialect, checks them
 * against the schema, and owns cancellation and lifecycle, so a technology is a value of this
 * shape and nothing else.
 *
 * @typeParam Conn - The native connection of the technology.
 * @remarks `signal` is only given to `connect`: cancelling an operation in flight is done by
 * closing the connection, which every operation must therefore tolerate.
 */
export interface RelationalDriverSpec<Conn> {
    /** Stable lowercase name of the technology, used in messages. */
    readonly name: string;
    readonly dialect: Dialect;
    /**
     * Opens a native connection.
     *
     * @throws With a message that never includes the connection URL or credentials.
     */
    connect(outputs: Readonly<Record<string, string>>, options: {
        readonly signal: AbortSignal;
    }): Promise<Conn>;
    /** Closes a connection once; Luqu never calls it twice. */
    close(connection: Conn): Promise<void>;
    /** Runs a query and returns its rows (those of `RETURNING` included). */
    query(connection: Conn, query: SqlQuery): Promise<readonly unknown[]>;
    /**
     * Stores one row and returns it as stored. Only for a technology whose `INSERT` cannot return the
     * row (no `RETURNING`): Luqu otherwise builds `INSERT ... RETURNING *` from the dialect.
     */
    readonly insert?: (connection: Conn, statement: InsertStatement) => Promise<unknown>;
    /** Reads tables, columns and primary keys as the database declares them. */
    catalog(connection: Conn): Promise<DatabaseSchema>;
    /** Recognizes a native error that reports a broken integrity rule. */
    constraint?(error: unknown): ConstraintInfo | undefined;
    readonly isolation?: IsolationSpec<Conn>;
}

/** A spec that can isolate databases. */
export type IsolatingSpec<Conn> = RelationalDriverSpec<Conn> & {
    readonly isolation: IsolationSpec<Conn>;
};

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

/**
 * The row type of a table: one property per column, `null` where the column is nullable.
 *
 * @typeParam T - A table of a {@link DatabaseSchema}, usually `typeof schema.users` of a generated file.
 */
export type Row<T extends TableSchema> = {
    readonly [K in keyof T['columns']]: T['columns'][K]['nullable'] extends true ? ValueOf<T['columns'][K]> | null : ValueOf<T['columns'][K]>;
};

/**
 * The values of an insert: columns that need one are required; nullable columns and columns with a
 * database default may be omitted; columns the database always generates are not accepted.
 */
export type Insert<T extends TableSchema> = {
    readonly [K in keyof T['columns'] as InsertMode<T['columns'][K]> extends 'required' ? K : never]: Row<T>[K];
} & {
    readonly [K in keyof T['columns'] as InsertMode<T['columns'][K]> extends 'optional' ? K : never]?: Row<T>[K];
};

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
 * Whether `value` has the shape the table declares: every column present with a value of its type,
 * `null` only where it is nullable. A guard, not a conversion: it is how a client tells a row it
 * can trust from a stale schema.
 *
 * @param table - The table of the generated schema.
 * @param value - A row as the driver returned it.
 * @returns `true` when `value` is a `Row<T>`.
 */
export declare function isRow<T extends TableSchema>(table: T, value: unknown): value is Row<T>;

export type ClientFactory<Client> = (outputs: Readonly<Record<string, string>>, context: {
    readonly signal: AbortSignal;
    readonly outputRoot: string;
    readonly outputProject?: string;
}) => Promise<Client>;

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
     * @param plugin - A capability plugin, for example `docker()` from `luqu/resources`.
     * @returns A new `Luqu` with the capability; this one is unchanged.
     * @throws If the capability is already registered here. A child made with `Luqu.with` can replace it.
     */
    use(plugin: Plugin): Luqu<B>;
    /**
     * Binds every resource an importer describes, each under its own name.
     *
     * @typeParam O - The outputs of each imported resource, by name.
     * @param importer - What describes the resources, for example `compose('./compose.yaml')` from `luqu/project`.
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

/**
 * A resource failed while the session was running.
 *
 * `cause` is the original error from the provider. `cleanup` holds the failures of releasing what
 * had been acquired, so a failure never hides another. `id` is the key of the failing resource in
 * the environment and `phase` the step that failed: `acquire`, `ready` or `release`.
 */
export declare class ResourceError extends LuquError {
    readonly id: string;
    readonly phase: 'acquire' | 'ready' | 'release';
    readonly cleanup: ResourceError[];
    constructor(id: string, phase: 'acquire' | 'ready' | 'release', cause: unknown);
}

/** The resources of an environment reference each other in a loop; `message` shows the loop. */
export declare class CycleError extends LuquError {
    constructor(path: readonly string[]);
}

/**
 * Orders an environment into levels that can start in parallel.
 *
 * Nothing is started: use it to validate an environment, or to see what would start and when.
 *
 * @param environment - Resources by name.
 * @returns Levels of resource names; every resource appears after the ones it references, and
 * declaration order is kept inside a level.
 * @throws {@link CycleError} if resources reference each other in a loop.
 * @throws If a reference points at a resource, binding or output that does not exist; the
 * message names the referrer, the input and the output.
 * @example
 * ```ts
 * plan({ db, api }); // [['db'], ['api']]
 * ```
 */
export declare function plan(environment: Environment): readonly (readonly string[])[];

/**
 * The part of an environment needed by some resources: those, plus everything they reference.
 *
 * @param environment - Resources by name.
 * @param names - The resources to keep.
 * @returns A new environment in declaration order, ready for `plan` or `withSession`.
 * @throws If a name, or a binding referenced along the way, is not in the environment.
 */
export declare function select(environment: Environment, names: readonly string[]): Environment;

/** What the callback of `withSession` receives. */
export interface Session {
    /** Unique id of this session, also the `luqu.session` label of the containers it created. */
    readonly id: string;
    /** The outputs of every resource, by resource name. */
    readonly outputs: Readonly<Record<string, Record<string, string>>>;
    /** Describes the isolated copies that still exist, such as the ones kept after a failed test. */
    kept(): Promise<readonly string[]>;
}

export interface SessionOptions {
    /** Cancels the session: what was acquired is released and `withSession` rejects with the reason. */
    readonly signal?: AbortSignal;
    /** How many resources of the same level start at once; default 4. */
    readonly concurrency?: number;
    /** Platform services providers may use, such as the container runtime. */
    readonly capabilities?: Capabilities;
    /** Deadline for releasing resources, independent of failure or cancellation; default 30 000. */
    readonly cleanupTimeoutMs?: number;
    /** Called while resources are acquired, for example with the lines of an image build. */
    readonly onProgress?: (event: ProgressEvent) => void;
}

/**
 * Starts an environment, runs `use` while it is ready, and releases everything afterwards.
 *
 * Resources start in dependency order, in parallel inside a level. Whatever happens to `use`
 * (it returns, throws, a resource dies, the signal aborts) resources are released in reverse
 * order, within the `cleanupTimeoutMs` deadline.
 *
 * @param environment - Resources by name.
 * @param use - Work to run against the ready environment.
 * @param options - Cancellation, concurrency, capabilities and the release deadline.
 * @returns What `use` returned.
 * @throws `ResourceError` when a resource fails to start, become ready or release, or dies
 * while `use` runs. Its `cause` is the provider's error, verbatim: providers must not put secrets in it.
 * @throws `CycleError` when the environment has a dependency loop.
 * @example
 * ```ts
 * const url = await withSession({ db: postgres() }, async (s) => s.outputs.db?.url, {
 *   capabilities: { containers: docker() },
 * });
 * ```
 */
export declare function withSession<T>(environment: Environment, use: (session: Session) => Promise<T>, options?: SessionOptions): Promise<T>;

/** Where a published container port is reachable from the test process. */
export interface Address {
    readonly host: string;
    readonly port: number;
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

/**
 * A container that Luqu starts for the session and removes afterwards.
 *
 * It needs the `containers` capability (`luqu.use(docker())`, or `capabilities.containers` in
 * `withSession`); without it the session fails with a message that says so. The container is
 * labelled with `luqu.session` and `luqu.resource`, and removed even when the session fails.
 *
 * @typeParam Extra - Names of the extra outputs declared in `expose`.
 * @param options - Image or Dockerfile build, published port, environment, readiness and derived outputs.
 * @returns A resource with the outputs `host`, `port`, `address` and one per `expose` key.
 * @throws If an `expose` key is reserved, `hostPort` is set without `port`, or not exactly one of
 * `image` and `build` is given.
 * @remarks Pinned host ports collide across concurrent sessions; the default random port does not.
 * @example
 * ```ts
 * const redis = container({
 *   image: 'redis:7',
 *   port: 6379,
 *   ready: { type: 'exec', command: ['redis-cli', 'ping'] },
 *   expose: { url: ({ host, port }) => `redis://${host}:${port}` },
 * });
 * // The project's own application, built from its Dockerfile:
 * container({ build: { context: '.' }, port: 3000, ready: { type: 'http', path: '/health' } });
 * ```
 */
export declare function container<const Extra extends string = never>(options: ContainerOptions<Extra>): Resource<ContainerOutputs<Extra>>;

/**
 * Infrastructure that already exists: staging, a shared database, a service someone else runs.
 *
 * Luqu never starts, resets or removes it, and does not check that it is reachable.
 *
 * @param outputs - The outputs to expose, by name; they may hold secrets, so never log them.
 * @returns A borrowed resource that exposes exactly these outputs; use it wherever the owned
 * resource it stands in for would be used, for example in `luqu.with({ db: external({ url }) })`.
 * @example
 * ```ts
 * const db = external({ url: process.env.DATABASE_URL ?? '' });
 * ```
 */
export declare function external<const O extends Record<string, string>>(outputs: O): Resource<{
    readonly [K in keyof O]: string;
}, O>;

/**
 * Gives each test or test file its own database, copied from a template that Luqu migrates once
 * per session; see `Resource.isolation`.
 *
 * @typeParam Conn - The native connection of the technology.
 * @param spec - The technology; its `isolation` provides the four operations that differ.
 * @param command - The migration command to run on the template, if the project declared one.
 * @returns The isolation port of a resource.
 * @remarks Every database it creates starts with `luqu_<session>_`, so everything left behind by a
 * worker that died is dropped when the session ends. It never drops a database it did not create
 * and its messages never include the connection URL.
 */
export declare function relationalIsolation<Conn>(spec: IsolatingSpec<Conn>, command?: readonly string[]): Isolation;

/** Readiness for a service that never listens, such as a background worker. */
export interface StartedReady {
    readonly type: 'started';
    /** How long the process must stay alive to count as ready; defaults to 1000 ms. */
    readonly settleMs?: number;
}

/** What a caller can watch of a service while it starts; callbacks must not throw. */
export interface ServiceObserver {
    /**
     * Each line the process prints on standard output or error. Giving it means the process's error
     * output is no longer shown on this process's own: the caller decides what to do with it.
     */
    readonly output?: (line: string) => void;
    /** The free port chosen for `{port}`, before the process starts. */
    readonly port?: (port: number) => void;
}

export interface ServiceOptions {
    /**
     * Executable and arguments; no shell is involved. Every `{port}` is replaced by a free loopback
     * port chosen for this run, and then the process does not need to announce one.
     */
    readonly command: readonly string[];
    /** Working directory; defaults to the current one. */
    readonly cwd?: string;
    /** Environment of the process; values may be references to other resources, and `{port}` is replaced as in `command`. */
    readonly env?: Readonly<Record<string, string | Ref>>;
    /**
     * Fixed loopback port (1–65535) for HTTP/TCP readiness. It must be free before the process starts
     * and cannot be combined with `{port}`. Another process can bind it after the check.
     */
    readonly port?: number;
    /** Probe the announced or given URL (30 seconds by default), or `started` for a process with no port. */
    readonly ready: PortReady | StartedReady;
    /** Watches the process: its output line by line and the port it was given. */
    readonly observe?: ServiceObserver;
}

/**
 * A local process that Luqu starts for the session and stops afterwards, together with the
 * processes it started (it runs in its own process group).
 *
 * Either the process prints `LUQU_READY http://127.0.0.1:<port>`, Luqu fills `{port}` with a
 * free port, or `port` specifies a fixed port that the process is already configured to use.
 * Luqu probes the URL and exposes it as `url`. With `ready: { type: 'started' }` there is no port
 * or `url`. A free-port check cannot reserve the port until the process binds it.
 *
 * @param options - Command, working directory, environment and readiness.
 * @returns A resource with the output `url`, or none with `started`. Put references in `env` to
 * start after other resources.
 * @example
 * ```ts
 * service({
 *   command: ['go', 'run', '.'],
 *   cwd: './backend',
 *   env: { DATABASE_URL: ref(db, 'url') },
 *   ready: { type: 'http', path: '/health' },
 * });
 * service({
 *   command: ['uvicorn', 'app:app', '--port', '{port}'],
 *   ready: { type: 'http', path: '/health' },
 * });
 * ```
 */
export declare function service(options: ServiceOptions & {
    readonly ready: StartedReady;
}): Resource<Record<string, never>, ProcessConfig>;

export declare function service(options: ServiceOptions & {
    readonly ready: PortReady;
}): Resource<{
    url: string;
}, ProcessConfig>;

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
 * A Luqu failure with a stable machine-readable code and an optional original cause.
 *
 * @remarks Codes include `resource_failed`, `dependency_cycle`, `timeout`, `unknown_binding`,
 * `name_taken`, `scope_violation`, `invalid_binding`, `capability_registered`,
 * `missing_resource`, `missing_schema`, `migration_failed`, `missing_output`, and
 * `isolation_unsupported`.
 */
export declare class LuquError extends Error {
    readonly code: string;
    /**
     * Creates an error with its code, message and standard error options.
     * @param code - Stable snake_case identifier.
     * @param message - Human-readable explanation.
     * @param options - Standard error options, including the original cause.
     */
    constructor(code: string, message: string, options?: ErrorOptions);
}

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

/**
 * A capability, tagged with the name it is registered under in {@link Capabilities}.
 *
 * @remarks `Luqu.use` registers it there, so a new capability is a new key of `Capabilities`; `use`
 * needs no change.
 */
export type Plugin = {
    readonly [K in keyof Capabilities]-?: NonNullable<Capabilities[K]> & {
        readonly capability: K;
    };
}[keyof Capabilities];

/** What a resource reports while it is acquired, so a long step is not silent. */
export interface ProgressEvent {
    /** The key the resource has in the environment. */
    readonly resource: string;
    /** What is happening, as a line of text. */
    readonly message: string;
    /** The line is output of the step (for example what a build prints), not a step itself. */
    readonly detail?: true;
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

/**
 * Typed stand-in for the resource bound under `binding`, created with {@link handle}.
 *
 * @typeParam Outputs - The outputs of the bound resource; exists only for the type checker.
 */
export interface Handle<Outputs extends Record<string, string> = Record<string, string>> {
    readonly type: 'luqu.handle';
    readonly binding: string;
    readonly outputs?: Outputs;
}

/**
 * A set of named resources that one source describes, such as the services of a Compose file.
 *
 * @typeParam Outputs - The outputs of each resource, by name.
 * @remarks `Luqu.use` binds every resource under its name, as if each had been written with `bind`.
 */
export interface Importer<Outputs extends Record<string, Record<string, string>> = Record<string, Record<string, string>>> {
    readonly resources: {
        readonly [K in keyof Outputs & string]: Resource<Outputs[K]>;
    };
    /** Optional project-generation capability contributed by this resource adapter. */
    readonly generator?: GeneratorCapability;
}

/** Resources by name. The key is the identity used in plans, errors and session outputs. */
export type Environment = Readonly<Record<string, Resource>>;

/**
 * Creates a typed stand-in for the resource that is, or will be, bound under `binding`.
 *
 * @typeParam O - The outputs the bound resource exposes; checked by {@link ref}.
 * @param binding - The key in the environment.
 * @returns A handle to pass to {@link ref}. It carries no runtime state.
 * @example
 * ```ts
 * const db = handle<{ url: string }>('db');
 * service({ command: ['./api'], env: { DATABASE_URL: ref(db, 'url') }, ready: { type: 'http', path: '/health' } });
 * ```
 */
export declare function handle<O extends Record<string, string>>(binding: string): Handle<O>;

/**
 * Makes a resource depend on an output of another one.
 *
 * Pass the resource itself to point at that exact object, or a {@link handle} to point at whatever
 * is bound under that name when the environment is planned.
 *
 * @param target - The resource, or a handle to it.
 * @param output - An output name the resource declares; a misspelled name does not compile.
 * @returns A reference to use as an input (`env` value) of another resource. Its value is
 * resolved only after the target is ready, and the target is started first.
 * @example
 * ```ts
 * const db = postgres();
 * const api = service({ command: ['./api'], env: { DATABASE_URL: ref(db, 'url') }, ready: { type: 'http', path: '/' } });
 * ```
 */
export declare function ref<O extends Record<string, string>, C, K extends keyof NoInfer<O> & string>(target: Resource<O, C> | Handle<O>, output: K): Ref<K>;
````

## Referenced, not exported

````text
export declare class HttpStatusError extends Error {
    readonly response: Response;
    readonly data: unknown;
    constructor(response: Response, data?: unknown);
}

export interface HttpRequestOptions {
    readonly signal?: AbortSignal;
    readonly validateRequest?: boolean;
}

type ParamsInput<TOperation> = TOperation extends {
    readonly params: infer TSchema extends StandardSchemaV1;
} ? StandardSchemaV1.InferInput<TSchema> : never;

export type OperationOutput<TOperation> = TOperation extends {
    readonly responses: infer TResponses;
} ? {
    [TStatus in keyof TResponses]: StatusNumber<TStatus> extends infer N extends number ? `${N}` extends `2${string}` ? SchemaOutput<TResponses[TStatus]> : never : never;
}[keyof TResponses] : TOperation extends {
    readonly response: infer TSchema extends StandardSchemaV1;
} ? StandardSchemaV1.InferOutput<TSchema> : never;

type LocationInput<TInput> = {
    readonly [K in keyof TInput as TInput[K] extends StandardSchemaV1 ? undefined extends StandardSchemaV1.InferInput<TInput[K]> ? never : K : never]: TInput[K] extends StandardSchemaV1 ? StandardSchemaV1.InferInput<TInput[K]> : never;
} & {
    readonly [K in keyof TInput as TInput[K] extends StandardSchemaV1 ? undefined extends StandardSchemaV1.InferInput<TInput[K]> ? K : never : never]?: TInput[K] extends StandardSchemaV1 ? StandardSchemaV1.InferInput<TInput[K]> : never;
};

export type OperationArguments<TOperation> = HttpContract[string] extends TOperation ? [input: never] : [TOperation] extends [{
    readonly params: StandardSchemaV1;
}] ? [input: ParamsInput<TOperation>, options?: HttpRequestOptions] : TOperation extends {
    readonly input: infer TInput;
} ? {
    [K in keyof TInput]-?: {} extends Pick<TInput, K> ? K : never;
}[keyof TInput] extends never ? {} extends LocationInput<TInput> ? [input?: LocationInput<TInput>, options?: HttpRequestOptions] : [input: LocationInput<TInput>, options?: HttpRequestOptions] : [input: never] : 'params' extends keyof TOperation ? [TOperation] extends [{
    readonly params?: never;
}] ? [options?: HttpRequestOptions] : [input: never] : [options?: HttpRequestOptions];

type SchemaOutput<TSchema> = TSchema extends StandardSchemaV1 ? StandardSchemaV1.InferOutput<TSchema> : undefined;

type StatusNumber<TStatus> = TStatus extends number ? TStatus : TStatus extends `${infer N extends number}` ? N : never;

type HttpResponseEvidence = {
    /** Declared response bodies are consumed; use body to inspect their captured text. */
    readonly response: Response;
    /** Undefined when no body was read, including a failed or oversized read. */
    readonly body: string | undefined;
};

type StatusResult<TStatus, TSchema> = StatusNumber<TStatus> extends infer N extends number ? `${N}` extends `2${string}` ? {
    readonly ok: true;
    readonly status: N;
    readonly data: SchemaOutput<TSchema>;
} & HttpResponseEvidence : {
    readonly ok: false;
    readonly status: N;
    readonly data: SchemaOutput<TSchema>;
} & HttpResponseEvidence : never;

export type HttpOperationResult<TOperation> = TOperation extends {
    readonly responses: infer TResponses;
} ? {
    [TStatus in keyof TResponses]: StatusResult<TStatus, TResponses[TStatus]>;
}[keyof TResponses] : ({
    readonly ok: true;
    readonly status: number;
    readonly data: OperationOutput<TOperation>;
} | {
    readonly ok: false;
    readonly status: number;
    readonly data: undefined;
}) & HttpResponseEvidence;

export type HttpRawResult = HttpResponseEvidence & {
    readonly requestValidation: 'valid' | 'skipped' | 'not-applicable';
    readonly responseValidation: {
        readonly ok: true;
        readonly data: unknown;
    } | {
        readonly ok: false;
        readonly error: HttpValidationError | HttpResponseParseError | HttpStatusError;
    };
};

export interface HttpClient<TContract extends HttpContract = HttpContract> {
    readonly get: (path: string, options?: HttpRequestOptions) => Promise<Response>;
    readonly call: <TKey extends keyof TContract & string>(name: TKey, ...args: OperationArguments<TContract[TKey]>) => Promise<OperationOutput<TContract[TKey]>>;
    readonly result: <TKey extends keyof TContract & string>(name: TKey, ...args: OperationArguments<TContract[TKey]>) => Promise<HttpOperationResult<TContract[TKey]>>;
    readonly raw: {
        <TKey extends keyof TContract & string>(name: TKey, ...args: OperationArguments<TContract[TKey]>): Promise<HttpRawResult>;
        <TKey extends keyof TContract & string>(name: TContract[TKey] extends {
            readonly input: HttpInput;
        } ? TKey : never, input: {
            path?: unknown;
            query?: unknown;
            headers?: unknown;
            body?: unknown;
        }, options: HttpRequestOptions & {
            readonly validateRequest: false;
        }): Promise<HttpRawResult>;
    };
}

export declare class HttpResponseParseError extends Error {
    readonly response: Response;
    constructor(response: Response, cause: unknown);
}

export declare class HttpValidationError extends Error {
    readonly phase: 'request' | 'response';
    readonly issues: readonly StandardSchemaV1.Issue[];
    constructor(phase: 'request' | 'response', issues: readonly StandardSchemaV1.Issue[]);
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface HttpInput {
    readonly path?: StandardSchemaV1;
    readonly query?: StandardSchemaV1;
    readonly headers?: StandardSchemaV1;
    readonly body?: StandardSchemaV1;
}

export type HttpOperation = {
    readonly method: HttpMethod;
    readonly path: string;
} & ({
    readonly response: StandardSchemaV1;
    readonly responses?: Readonly<Record<number, StandardSchemaV1 | undefined>>;
} | {
    readonly response?: StandardSchemaV1 | undefined;
    readonly responses: Readonly<Record<number, StandardSchemaV1 | undefined>>;
}) & ({
    readonly params?: StandardSchemaV1;
    readonly input?: never;
} | {
    readonly input: HttpInput;
    readonly params?: never;
});

type ValueOf<C extends ColumnSchema> = {
    string: string;
    number: number;
    boolean: boolean;
    json: unknown;
    date: Date;
    bytes: Uint8Array;
}[C['type']];

type InsertMode<C extends ColumnSchema> = C extends {
    readonly generated: true;
} ? 'never' : C extends {
    readonly default: true;
} | {
    readonly nullable: true;
} ? 'optional' : 'required';

type Comparable = 'string' | 'number' | 'boolean' | 'date';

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

/** Readiness for a service that announces or is given a loopback port. */
export type PortReady = Exclude<Ready, {
    type: 'exec';
}>;

/** How to start a local process and when it counts as ready. */
export interface ProcessConfig {
    /** Working directory. */
    readonly cwd: string;
    /** Executable and arguments; no shell is involved. */
    readonly command: readonly string[];
    readonly env?: Readonly<Record<string, string>>;
    /** Fixed loopback port (1–65535) for HTTP/TCP readiness; cannot be combined with `{port}`. */
    readonly port?: number;
    /** Probe after the process prints `LUQU_READY <url>`, is given `{port}`, or uses `port`; 30 seconds by default. */
    readonly ready: PortReady | StartedReady;
    readonly observe?: ServiceObserver;
}

export declare const httpMethods: readonly ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export type DiscoveryMethod = (typeof httpMethods)[number];

export interface OperationSelection {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
}

/** Where an Express service is read from; the single operation is the one to import. */
export interface ExpressSourceOptions {
    readonly root: string;
    readonly entry: string;
    readonly operation: OperationSelection;
}

export interface FastifySourceOptions {
    readonly root: string;
    readonly entry: string;
    readonly operations: readonly OperationSelection[];
}

/** What the Go analyzer needs; Fiber and Gin read the same shape. */
export interface GoSourceOptions {
    readonly root: string;
    readonly analyzer?: string;
    readonly operations: readonly OperationSelection[];
}

export type FiberSourceOptions = GoSourceOptions;

export type GinSourceOptions = GoSourceOptions;
````
