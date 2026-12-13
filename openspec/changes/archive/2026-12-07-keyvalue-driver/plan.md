# Key-value driver family

## Scope and decisions

Check whether the driver contract serves a key-value store, using Redis. **It does not as it is**: the relational contract is relational in `Dialect`, `catalog`, `select/count/insert` with filters, `ConstraintViolation` and `DatabaseSchema`; a Redis driver would fill them with nothing. What generalizes is the lifecycle (connect and close once, cancellation of `connect`, session prefix and cleanup, owned resources only). So a key-value store is a **sibling family**, not a stretched relational contract, which the earlier design already anticipated (`Relational*` names, a future `databases/keyvalue/`).

The adapter is named for the protocol: Redis, Valkey, Dragonfly and KeyDB speak RESP, so `redisDriver` is one value used by a `redis()` resource and by any resource of a compatible server that differs only in image and readiness. That is the "technology is a value" rule applied to a family, and it is the proof asked for: one driver, several servers, one conformance suite.

Delta spec: `keyvalue-drivers` (new). A proposal approves no API, module, package, dependency or policy change: everything under "Needs approval" waits for the maintainer.

**Contract** (in `@tinfra/runtime/databases`, next to `relational/`):

```ts
interface KeyValueDriverSpec<Conn> {
  readonly name: string;
  connect(outputs, { signal }): Promise<Conn>;
  close(conn): Promise<void>;
  get(conn, key): Promise<string | undefined>;
  set(conn, key, value, options: { ttlSeconds?: number }): Promise<void>;
  delete(conn, key): Promise<boolean>;
  exists(conn, key): Promise<boolean>;
  scan(conn, pattern): Promise<readonly string[]>; // count(pattern) is built on it
  ttl(conn, key): Promise<number | undefined>;
}
```

`defineKeyValueDriver(spec)` returns the Promise-facing driver, like `defineRelationalDriver`; `keyValueClient(driver, outputs)` is the shared client. The shared part (session scope, cleanup, migration command) is reused from `providers/isolation`, generalized from "databases" to "namespaces".

**Isolation.** Redis has no template. An index of a logical database per test (`SELECT n`, `COPY key key DB n` for a migrated template) is the only option the service under test also sees, because the URL carries `/n`; it caps concurrency at the server's `databases` setting (16 by default). A key prefix is respected only by Tinfra's own client. Whether Dragonfly supports `COPY ... DB` and 16 databases must be measured before promising it.

**Decisions (approved by the maintainer):**

1. Family layout: `src/<driver>/` with the family declared in the registry; `postgres` and `mysql` do not move.
2. First-version isolation: none. A logical database index per test comes after measuring Dragonfly (`COPY ... DB`, 16 databases); `providers/isolation` is not generalized until then.
3. Client surface: strings only (`get`, `set` with `ttlSeconds`, `delete`, `exists`, `count`).
4. Client library: `ioredis`, an optional peer of `@tinfra/databases`, added to the external-dependency allowlist in Phase 2.
5. A `store` field on `Resource` next to `schema`; `Tinfra.bind(name, resource, { store: true })` yields `{ url, client }`.

**Measured on Dragonfly v2.1.0:** `COPY key key DB 1` works and the server has 16 databases (`SELECT 16` is out of range), so the logical-database isolation of decision 2 can serve it later.

**Risks.** A contract this small can still be too relational-flavoured: the in-memory driver and a second server are what prove it. Dragonfly and Valkey differ from Redis in commands (`COPY`, `OBJECT`, `SCAN` ordering); the suite must use only what all of them share. A type system without a schema makes `client.get` always `string | undefined`.

## Phase 1: Specification and client in the core

- [x] 1.1 Add `KeyValueDriverSpec`, `defineKeyValueDriver` and the shared client, with an in-memory driver as the second implementation and a conformance suite.
- [x] 1.2 Add the `Resource.store` field and `ContainerResourceSpec.keyValueDriver` (decision 5), and `bind(..., { store: true })` in `tinfra`. Isolation is deferred (decision 2).
- [x] 1.3 Verify with `verify:checks`, the unit tests and the distribution consumer coverage.

## Phase 2: `redisDriver` and its servers

- [x] 2.1 Add the driver module (decisions 1 and 4) with the fixed files, registered after approval. The registry declares `family: "keyvalue"` and `DRIVER-001/002` follow it (pulled forward from 3.1 so the check stays green).
- [x] 2.2 Conformance against real Redis, Valkey and Dragonfly, started with Docker.
- [x] 2.3 Give `redis()` its client and add `valkey()` and `dragonfly()` resources.
- [x] 2.4 Example (`examples/cache`) and verification.

## Phase 3: Enforce the shape of both families

- [x] 3.1 Document "add a key-value driver" (the rules already follow the declared family).
- [x] 3.2 Verify with `check:architecture` and `verify:fast`.
