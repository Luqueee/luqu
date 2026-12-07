# Public API: @luqu/databases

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
 * Needs the optional peer `ioredis`. It only uses commands those servers share.
 *
 * @example
 * ```ts
 * await using client = await keyValueClient(redisDriver, { url: 'redis://127.0.0.1:6379' });
 * ```
 */
export declare const redisDriver: import("@luqu/runtime").KeyValueDriver;
````
