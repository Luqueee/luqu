# @luqu/databases

The database technologies Luqu can talk to. Each technology is a **driver**: a value that implements the relational contract of `@luqu/runtime` (`RelationalDriverSpec`) and nothing else, so adding one never changes the core or `@luqu/containers`.

```
src/
  index.ts          the only public barrel: one named export per driver
  <driver>/         one folder per technology, always the same files
    index.ts        exports the driver
    driver.ts       the specification: connection, statements, catalog, isolation wiring
    dialect.ts      pure: identifier quoting and parameter placeholders
    catalog.ts      reads tables, columns and keys into a `DatabaseSchema`
    isolation.ts    the operations that create, copy, drop and list databases
    errors.ts       maps native errors (connection, integrity rules) to portable ones
    loader.ts       loads the client library lazily; importing the package loads none
test/<driver>/      mirrors the files above
```

`pg`, `mysql2` and `ioredis` are optional peer dependencies, each loaded when its driver connects. Luqu owns everything that is the same for every technology (statements from the dialect, lifecycle, cancellation, the isolation template and copies, the migration command); a driver only provides what differs.

```ts
import { mysqlDriver, mysqlIsolation, postgresDriver, postgresIsolation } from '@luqu/databases';
```

`redisDriver` is the key-value driver of the Redis protocol (`src/redis/`, family `keyvalue` in the registry: `index`, `driver`, `errors` and an optional `loader`, with a `conformance` test that runs `runKeyValueDriverConformance`). One driver serves Redis, Valkey and Dragonfly, and its test runs the same suite against all three.

Containerized databases (`postgres()` in `@luqu/containers`) receive their driver from here.

## Add a driver

Create `src/<driver>/` with the files above, register the module in `tooling/policies/registry.json`, export it from `src/index.ts` and mirror its tests under `test/<driver>/`. `bun run check:architecture` enforces the shape:

- `DRIVER-001`: exactly `index`, `driver`, `dialect`, `catalog`, `isolation`, `errors` and, optionally, `loader`.
- `DRIVER-002`: `dialect`, `catalog` and `conformance` tests (and `loader` when it has a loader). The conformance test runs `runRelationalDriverConformance` from `@luqu/runtime` against a real server; the PostgreSQL one starts its own with Docker.
- `DRIVER-003`: `dialect.ts` imports only types.
