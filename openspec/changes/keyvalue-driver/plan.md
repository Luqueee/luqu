# Key-value driver family

## Scope and decisions

Check whether the driver contract serves a key-value store, using Redis. **It does not as it is**: the relational contract is relational in `Dialect`, `catalog`, `select/count/insert` with filters, `ConstraintViolation` and `DatabaseSchema`; a Redis driver would fill them with nothing. What generalizes is the lifecycle (connect and close once, cancellation of `connect`, session prefix and cleanup, owned resources only). So a key-value store is a **sibling family**, not a stretched relational contract, which the earlier design already anticipated (`Relational*` names, a future `databases/keyvalue/`).

The adapter is named for the protocol: Redis, Valkey, Dragonfly and KeyDB speak RESP, so `redisDriver` is one value used by a `redis()` resource and by any resource of a compatible server that differs only in image and readiness. That is the "technology is a value" rule applied to a family, and it is the proof asked for: one driver, several servers, one conformance suite.

Delta spec: `keyvalue-drivers` (new). A proposal approves no API, module, package, dependency or policy change: everything under "Needs approval" waits for the maintainer.

**Contract** (in `@luqu/runtime/databases`, next to `relational/`):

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
  readonly isolation?: KeyValueIsolationSpec<Conn>;
}
```

`defineKeyValueDriver(spec)` returns the Promise-facing driver, like `defineRelationalDriver`; `keyValueClient(driver, outputs)` is the shared client. The shared part (session scope, cleanup, migration command) is reused from `providers/isolation`, generalized from "databases" to "namespaces".

**Isolation.** Redis has no template. An index of a logical database per test (`SELECT n`, `COPY key key DB n` for a migrated template) is the only option the service under test also sees, because the URL carries `/n`; it caps concurrency at the server's `databases` setting (16 by default). A key prefix is respected only by Luqu's own client. Whether Dragonfly supports `COPY ... DB` and 16 databases must be measured before promising it.

**Needs approval (decisions pending):**

1. The family layout: `src/<driver>/` with a declared family in the registry, or `src/relational/<driver>/` and `src/keyvalue/<driver>/` (moves `postgres` and `mysql`, mechanical but wide). `DRIVER-001..003` must tell families apart either way.
2. First-version isolation: logical database index (limit 15) or none.
3. Client surface: strings only, or also hashes (`hget`, `hgetall`, `hset`).
4. The client library: `ioredis` (optional peer of `@luqu/databases`, external dependency allowlist) or `redis`.
5. A new field on `Resource` next to `schema`, and the wiring in `luqu` to expose `cache.client` without a schema.

**Risks.** A contract this small can still be too relational-flavoured: the in-memory driver and a second server are what prove it. Dragonfly and Valkey differ from Redis in commands (`COPY`, `OBJECT`, `SCAN` ordering); the suite must use only what all of them share. A type system without a schema makes `client.get` always `string | undefined`.

## Phase 1: Specification and client in the core

- [ ] 1.1 Add `KeyValueDriverSpec`, `defineKeyValueDriver` and the shared client, with an in-memory driver as the second implementation and a conformance suite.
- [ ] 1.2 Generalize the isolation lifecycle (decision 2) and the `Resource` field (decision 5); reflect it in `luqu`.
- [ ] 1.3 Verify with `verify:checks`, the unit tests and the distribution consumer coverage.

## Phase 2: `redisDriver` and its servers

- [ ] 2.1 Add the driver module (decisions 1 and 4) with the fixed files, registered after approval.
- [ ] 2.2 Conformance against real Redis and Dragonfly (and Valkey if it adds no cost), started with Docker.
- [ ] 2.3 Give `redis()` its client and add `dragonfly()` and `valkey()` resources if the maintainer wants them.
- [ ] 2.4 Example and verification.

## Phase 3: Enforce the shape of both families

- [ ] 3.1 Teach `DRIVER-001..003` the declared family; document "add a key-value driver".
- [ ] 3.2 Verify with `check:architecture` and `verify:fast`.
