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

Containerized databases (`postgres()` in `@luqu/containers`) receive their driver from here.

## Add a driver

A driver belongs to one of two families, declared by its module in `tooling/policies/registry.json` (`family`, `relational` when omitted). Relational drivers implement `RelationalDriverSpec`; key-value drivers implement `KeyValueDriverSpec` (see below).

Create `src/<driver>/` with the files above, register the module in `tooling/policies/registry.json`, export it from `src/index.ts` and mirror its tests under `test/<driver>/`. `bun run check:architecture` enforces the shape:

- `DRIVER-001` (relational): exactly `index`, `driver`, `dialect`, `catalog`, `isolation`, `errors` and, optionally, `loader`.
- `DRIVER-002` (relational): `dialect`, `catalog` and `conformance` tests (and `loader` when it has a loader). The conformance test runs `runRelationalDriverConformance` from `@luqu/runtime` against a real server; the PostgreSQL one starts its own with Docker.
- `DRIVER-003`: `dialect.ts` imports only types.

## Add a key-value driver

A key-value driver serves a protocol, not a product: `redisDriver` (`src/redis/`) speaks RESP, so one value serves Redis, Valkey, Dragonfly and KeyDB, and a resource of each differs only in image and readiness. Name a driver after the protocol it speaks.

1. Create `src/<driver>/` with `index`, `driver`, `errors` and, optionally, `loader` (lazy client library). `driver.ts` exports `defineKeyValueDriver<Conn>({ name, connect, close, get, set, delete, exists, scan, ttl })`; Luqu validates keys, values and lifetimes and closes each connection once.
2. Register the module with `"family": "keyvalue"` and `allowedModules: ["@luqu/runtime/databases"]`, export it from `src/index.ts` and add the client library as an optional peer dependency.
3. Add `test/<driver>/conformance.test.ts` (plus `loader.test.ts` with a loader): start a real server with Docker and run `runKeyValueDriverConformance` against it. A protocol shared by several servers runs the same suite on each.
4. Give a container resource `keyValueDriver: <driver>`; `luqu.bind(name, resource, { store: true })` then yields a typed `client`.

`check:architecture` enforces it: `DRIVER-001` requires exactly `index`, `driver`, `errors` and optionally `loader` (no dialect or catalog), and `DRIVER-002` requires the `conformance` test (and `loader` when it has a loader).
