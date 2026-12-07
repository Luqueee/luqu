# Public API: @luqu/containers

<!-- Changes require maintainer review. -->

## Exports

````text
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
 * your `docker login` credentials; `via: 'api'` uses the Engine API and needs the optional peer
 * `dockerode`. `reaper: false` turns off the reaper described below.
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
 * `docker()`: it needs the optional peer `testcontainers`, loaded on the first operation, so
 * importing this package loads nothing and starting nothing happens until a resource asks.
 *
 * @returns A {@link ContainerPlugin}: a container runtime that `luqu.use` recognizes.
 * @throws At the first operation, if `testcontainers` is not installed.
 * @remarks Ports publish on 127.0.0.1 only. The library offers no way to ask for that, so the
 * engine sets it through members of `GenericContainer` that are `protected`; the peer version is
 * pinned and a test fails if a newer one stops honouring it. Cancelling a start waits for the
 * library to finish and then removes whatever it created, found by a label of its own.
 * @example
 * ```ts
 * const lq = luqu.use(testcontainers()).bind('db', postgres());
 * ```
 */
export declare function testcontainers(): ContainerPlugin;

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

/** Docker Engine API through a socket; needs the optional `dockerode` peer. */
interface ApiOptions {
    readonly via: 'api';
    /** Where the daemon is; default is `DOCKER_HOST` or the default socket. */
    readonly connection?: ContainerConnection;
    readonly reaper?: boolean;
}
```
