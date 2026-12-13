# Databases package and driver contract

## Scope and decisions

Move database technologies out of `@tinfra/containers` into a package per capability, `@tinfra/databases`, and replace the Promise-style `RelationalDriver` of `database-driver-port` with one Effect contract plus a strict, identical folder shape for every driver. The current layout (PR #102) was a copy of the PostgreSQL code rather than a design for N drivers: each driver would invent its own file names, repeat the Promise wrapper (`settle`), the isolation lifecycle and the migration runner, throw untyped errors, and live in a package that owns Docker engines and carries `pg` as a peer.

Delta spec: `relational-drivers` (new). `database-driver-port` is still in review: its `database-driver` capability is replaced by this change, so before archiving either, drop the `database-driver` delta and archive `database-driver-port` first. `database-isolation` keeps its observable behavior (only its implementation moves), so it gets no delta. Applies "Generalize, do not specialize" and "Effect" of `AGENTS.md`.

**Decision on the contract (maintainer, 2026-12-07): option B.** `EFFECT-002` forbids exposing Effect in any entry point, and amending it was declined, so the contract is Promise-based and Effect stays inside the core. Effect-based specifications, `@tinfra/runtime/effect`, `fromPromiseDriver`, the tagged errors `ConnectionFailed`/`QueryFailed`/`CatalogFailed`/`IsolationFailed` and `insertReturning` are dropped; cancellation depends on closing the connection, which `AGENTS.md` discourages for new code and is named as an exception here. The contract below is the Effect draft that was rejected; the implemented shape is in Phase 1.

**Approved by the maintainer (2026-12-07):**

- New package `@tinfra/databases` (capability name, not a technology). One module per technology inside it (`src/postgres/`, later `mysql/`, `sqlite/`), exported by name from the root so importing loads no client library.
- Isolation lifecycle moves into the core contract; drivers only provide four operations.
- The contract is Effect; the Promise face is derived once; an explicit Effect-facing entry point is offered to authors, never required. Typed `ConstraintViolation`. One scope per resource.

**Contract** (in `@tinfra/runtime/databases`, the only place that runs Effect for it):

```ts
interface Dialect {
  // pure, no I/O
  readonly quote: (name: string) => string;
  readonly placeholder: (index: number) => string; // $1 | ? | :1
  readonly insertReturning: 'returning' | 'lastInsertId';
  readonly columnTypes: Readonly<Record<string, ColumnType>>;
}
interface RelationalDriverSpec<Conn> {
  readonly name: string;
  readonly dialect: Dialect;
  connect(outputs: Outputs): Effect<Conn, ConnectionFailed, Scope>;
  query(conn: Conn, q: Query): Effect<readonly Row[], QueryFailed | ConstraintViolation>;
  catalog(conn: Conn): Effect<DatabaseSchema, CatalogFailed>;
  readonly isolation: {
    createTemplate(admin: Conn, name: string): Effect<void, IsolationFailed>;
    copy(admin: Conn, from: string, to: string): Effect<void, IsolationFailed>;
    drop(admin: Conn, name: string): Effect<void, IsolationFailed>;
    list(admin: Conn, prefix: string): Effect<readonly string[], IsolationFailed>;
  };
}
```

The core builds `select`, `count` and `insert` statements from the dialect, owns the `Scope`, interruption (`Effect.runPromise(effect, { signal })`), timeouts, the isolation lifecycle and the migration command, and exposes `RelationalDriver` (Promise) as today. `RelationalDriver` is also a `Context.Service` so tests can provide the in-memory driver as a `Layer`.

**Shape** (enforced by a new `DRIVER-001..003` rule next to `ENGINE-001..003` in `tooling/architecture/src/validation/project-rules/engines.ts`, same mechanism):

```
packages/databases/src/<driver>/{index,driver,dialect,catalog,isolation,errors}.ts  (+ loader.ts)
packages/databases/test/<driver>/{dialect,catalog,conformance}.test.ts
```

**Still to approve before Phase 2:** the registry entries for `@tinfra/databases` (profile, allowed dependencies `@tinfra/runtime`), its entry point `@tinfra/databases/effect` for Effect-facing authors, and the registry pattern that registers every `src/<driver>` as a module of the same template instead of one hand-written entry each. A proposal approves none of them.

**Risks.** MySQL has no `RETURNING`: `insertReturning: 'lastInsertId'` means the core re-reads the row by primary key, which needs a primary key; tables without one are rejected for `insert` on such drivers. `ConstraintViolation.column` is not available for every native error and stays optional. One scope per resource changes when connections open (at resource start, not at first use) and must keep `database-isolation` scenarios green. The conformance suite must run against a real database (Docker) for each driver, which the repository has no category for yet (Phase 3).

## Phase 1: Specification contract in the core

**Contracts:** in `@tinfra/runtime`: `RelationalDriverSpec<Conn>` (`name`, `dialect`, `connect`, `close`, `query`, `catalog`, optional `constraint` and `isolation`), `Dialect`, `SqlQuery`, `IsolationSpec<Conn>`, `IsolatingSpec<Conn>`, `ConstraintInfo`, `ConstraintKind`, `ConstraintViolation`, `defineRelationalDriver(spec)` (returns the `RelationalDriver` the client already uses) and `relationalIsolation(spec, migrate?)` (returns an `Isolation`). The isolation lifecycle lives in the new module `@tinfra/runtime/providers/isolation` because `databases` cannot import `resources` (a cycle) and `Isolation` belongs to resources.

**Deviations:** `insertReturning` is dropped (no second technology proves it; `insert` is `RETURNING *` until one does); `count` reads the column `count` and converts it, because `::int` is PostgreSQL's; `IsolationSpec` also carries `adminUrl`, `databaseUrl` and `check`, which the core cannot know; `ConstraintViolation` extends `Error` with `code = 'constraint_violation'`, not `TinfraError`, for the same cycle; a foreign-key violation reports no `column` in PostgreSQL. The PostgreSQL driver in `@tinfra/containers` is rewritten on the contract (its files are not yet in the final shape; Phase 2) and `effect` leaves its dependencies.

- [x] 1.1 Add the specification types, `defineRelationalDriver`, the dialect-driven statements and `ConstraintViolation`.
- [x] 1.2 Move the isolation lifecycle and the migration runner into the core as `relationalIsolation`.
- [x] 1.3 Rewrite the PostgreSQL driver as a specification; keep `relationalClient` and the in-memory driver unchanged.
- [x] 1.4 Verify: unit tests for two dialects, constraint mapping, close-once and the isolation lifecycle with a fake technology; `verify:checks`; `example:database` and `example:go-checkout`; consumer coverage in `tests/distribution`.

## Phase 2: `@tinfra/databases` with PostgreSQL as the template

**Contracts:** package `@tinfra/databases` exporting `postgresDriver` and `postgresIsolation`; `ContainerResourceSpec.relationalDriver` and `isolation` receive them; `pg` is an optional peer of `@tinfra/databases` only. `src/postgres/` has `index`, `driver`, `dialect`, `catalog`, `isolation`, `errors` and `loader`; `test/postgres/` mirrors them.

**Deviations:** the package profile is a new `driver` profile (foundation, contracts, engine), and `integration` may now depend on `driver`, because `containers` (integration) depends on `databases` and `databases` needs `@tinfra/runtime` (engine); approved by the maintainer. The module is registered by hand in `registry.json`; the registry pattern is not built, since the `DRIVER-*` rules of Phase 3 are what keep drivers identical. The exports are `postgresDriver`/`postgresIsolation` (no `postgres`, which `@tinfra/containers` already exports as a resource). Tests for `catalog`, `driver`, `isolation`, `dialect` and `loader` mock `pg`; the conformance test arrives in Phase 3.

- [x] 2.1 Create the package, register it and move `drivers/postgres` into `src/postgres/`; delete `drivers/` and the `pg` peer from `@tinfra/containers`.
- [x] 2.2 The PostgreSQL specification on the contract (done in Phase 1; error mapping of `23505`, `23503`, `23502`, `23514` covered by `dialect.test.ts`).
- [x] 2.3 `postgres()` of `@tinfra/containers` takes the driver from `@tinfra/databases`.
- [x] 2.4 Verify: `example:database`, `example:go-checkout`, `verify:checks`, 713 unit tests, consumer coverage of the new package. Importing `@tinfra/databases` loads no `pg` (`loader.ts` imports it on connect).

## Phase 3: Enforce the shape and the conformance

**Contracts:** none public.

**Tests:** `tooling/architecture/test/validation/shape/drivers.test.ts` (missing file, invented file, missing conformance test, loader without its test, dialect with a runtime import); `packages/databases/test/postgres/conformance.test.ts` against a real PostgreSQL.

**Deviations:** the conformance test starts its own `postgres:17` with `docker run` instead of a new CI category, because `POLICY-002` forbids conditional skips and the maintainer chose no exception; it therefore needs Docker wherever `test:unit` runs, and the `verify` job of CI (ubuntu, Docker present) already runs it. `DRIVER-*` apply to every package with the `driver` profile. `DRIVER-003` approximates "no I/O" as "the dialect imports only types". The architecture tests for shapes moved to `test/validation/shape/` to stay inside the directory limit.

- [x] 3.1 Add `DRIVER-001` (file names), `DRIVER-002` (mirrored tests, mandatory `conformance.test.ts`) and `DRIVER-003` (`dialect.ts` is pure) to the architecture check.
- [x] 3.2 Run the shared conformance suite plus insert, generated values and `ConstraintViolation` against a real PostgreSQL.
- [x] 3.3 Document "add a driver" in `packages/databases/README.md`.
- [x] 3.4 Verify with `bun run check:architecture` and `bun run verify:fast`.
