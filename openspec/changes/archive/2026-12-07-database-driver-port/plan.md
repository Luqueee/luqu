# Database driver port

## Scope and decisions

Replace the three loose PostgreSQL functions (`introspectPostgres`, `postgresClient`, `postgresIsolation`) and the `introspect`/`client`/`isolation` fields of `ContainerResourceSpec` with one **driver port** in `@tinfra/runtime`, implement PostgreSQL as its first driver written on Effect, and build typed fixture `insert` on top of it. Delta specs: `database-driver` (new) and `database-introspection`. `database-isolation` keeps its observable behavior; only its implementation moves to Effect. Applies [ADR 0013](../../../docs/decisions/0013-infrastructure-importers-and-database-types.md) and the "Generalize, do not specialize" and "Effect" rules of `AGENTS.md`; ADR 0013 gets an amendment (writes were out of scope).

**Port (Promise face, no Effect type exported).**

```ts
interface RelationalDriver {
  connect(
    outputs: Readonly<Record<string, string>>,
    options: { signal: AbortSignal },
  ): Promise<RelationalConnection>;
}
interface RelationalConnection extends AsyncDisposable {
  catalog(): Promise<DatabaseSchema>;
  run(statement: Statement): Promise<readonly unknown[]>;
}
type Statement =
  | { op: 'select'; table: string; where: Where; orderBy: readonly string[]; limit?: number }
  | { op: 'count'; table: string; where: Where }
  | { op: 'insert'; table: string; values: Record<string, unknown> };
```

**One implementation, two faces.** The driver is written with `Effect.acquireRelease` and `Scope` (connection, admin connection, template database, migration child process), `Data.TaggedError` errors and `Effect.gen`. The Promise face is a single `Effect.runPromise(effect, { signal })` at the edge of the driver module, not a second implementation. No `try`/`finally`, manual `AbortSignal` listeners or cleanup arrays remain in `drivers/postgres`.

**Shared semantics live once.** `databaseClient(driver, schema)` and `relationalSchemaSource(driver, { migrate })` in `@tinfra/runtime` (existing `resources` module) own table lookup, filter and key rules, insert column rules, row checking and the stale-schema message. The PostgreSQL driver keeps only statement compilation (pure, parameterized, quoted identifiers), the catalog query, isolation and migration.

**Technology is a value.** `defineContainerResource` takes `driver` instead of three functions; `postgres()` passes `postgresDriver`. `Isolation` keeps its shape and is built by the driver from the same connection primitives. A resource only gets a client when its description supplies a driver, so `external()` and attached sessions never offer `insert`.

**Second user of the port.** An in-memory driver in the runtime test fixtures runs the same conformance suite as PostgreSQL (`runRelationalDriverConformance`, next to `runContainerConformance`). It is what proves the port; no other database is added.

**Approvals needed from the maintainer before Phase 1 starts** (a proposal approves none of them):

- New public types in `@tinfra/runtime`: `RelationalDriver`, `RelationalConnection`, `Statement`, `Insert`, `databaseClient`, `relationalSchemaSource`, `runRelationalDriverConformance`; new optional `ColumnSchema.default` and `ColumnSchema.generated`; `RelationalClient.insert`; breaking change to the public `ContainerResourceSpec` (pre-release, no external users known).
- `effectExecution: true` for `@tinfra/containers/drivers/postgres` and for the `@tinfra/runtime/resources` module (the only places that call `Effect.runPromise` for this port). No new module, package or entry point is requested.
- Where a typed schema lives in a repository example. `tinfra introspect` writes `.tinfra/<name>/schema.ts`, which is git-ignored, so a clean checkout cannot type-check an example that imports it, and a committed copy is rejected by `check:architecture` (STRUCT-007: hidden path, not under `src`). Options: (a) `introspect` accepts an output directory and the repository registers generated files as exempt from format and structure rules; (b) examples bootstrap the file before type checking; (c) examples keep a hand-written schema. This only affects Phase 3.

**Risks.** The PostgreSQL `json` column type also covers arrays, and `pg` serializes arrays as Postgres arrays, so inserting a JS array into a `jsonb` column fails; Phase 3 documents it rather than guessing the column's real type. `information_schema.columns.column_default` also covers serial and expression defaults; identity `ALWAYS` and `is_generated = 'ALWAYS'` are the only unwritable columns. Moving isolation to Effect must not change cleanup order (`database-isolation` scenarios are the guard).

A Promise-style prototype of `insert` and the Go checkout fixtures was verified in a scratch checkout and discarded; only its test scenarios carry over, not its structure.

## Phase 1: Driver port and shared client

**Contracts:** the types above, `databaseClient`, `relationalSchemaSource`, `runRelationalDriverConformance`; `get`, `find` and `count` keep their signatures.

**Tests:** client semantics against the in-memory driver (unknown table, non-comparable filter, composite key, stale row message without values, dispose closes the connection); conformance suite passes for the in-memory driver; type tests for `Row`, `Where`, `Key`.

- [x] 1.1 Add the port, its statements and the in-memory driver fixture to `@tinfra/runtime`, with the conformance suite.
- [x] 1.2 Move client validation and row checking from `drivers/postgres/client.ts` into the shared client; keep read behavior byte-identical.
- [x] 1.3 Verify with focused runtime, containers and tinfra tests, `bun run lint`, `check:architecture`, `check:api` (reports updated), `check:specs`, `format:check` and the type check. `bun run verify:fast` and the Docker examples are not run yet.

Deviations from this plan, found while applying Phase 1:

- `RelationalConnection` has `select(statement)` and `count(statement)` instead of one `run(statement)`: it needs no `Statement` union, no result conditional type and no cast. `insert` is added in Phase 3.
- The shared client now lives in `packages/runtime/src/databases/relational/` (see `reorganize-runtime-modules`); `@tinfra/runtime/resources` stays `pure`.
- Registry: one edge added, `@tinfra/containers/resources` to `@tinfra/runtime/databases`, so `defineContainerResource` can call `relationalSchemaSource`. `@tinfra/containers` now lists `effect` in its dependencies.
- `ContainerResourceSpec.driver` already replaces `introspect` and `client`; `isolation` moves in Phase 2.

## Phase 2: PostgreSQL driver on Effect

**Contracts:** no public change beyond `ContainerResourceSpec.driver` replacing `introspect`, `client` and `isolation`.

**Tests:** pure statement compilation (quoting, parameters, `DEFAULT VALUES`); catalog mapping; cancellation while connecting and after connecting releases the connection; isolation scenarios of `database-isolation` unchanged; conformance suite against PostgreSQL.

- [x] 2.1 Split `drivers/postgres` into connection, catalog, statements, isolation, migration and driver files; delete `client.ts` and `introspect.ts`.
- [x] 2.2 Rewrite connection, admin connection, template database and migration process with `acquireRelease`; run the Promise face once at the edge with the caller's signal.
- [x] 2.3 Switch `defineContainerResource` and `postgres()` to `driver`; remove the three old fields.
- [x] 2.4 Verify with the driver tests, `bun run example:database`, `bun run example:go-checkout` (all three Go scenarios) and `bun run verify:checks`. Not done: running the conformance suite against a real PostgreSQL, because the repository has no Docker integration category for package tests; the driver is covered by unit tests with a mocked `pg` and by the examples.

## Phase 3: Typed fixture `insert`

**Contracts:** `RelationalClient.insert`, `Insert<T>`, `ColumnSchema.default` and `generated`.

**Tests:** type tests for required, optional and rejected columns; statement tests for parameters and `DEFAULT VALUES`; catalog tests for serial, identity by default and always, generated expressions; ownership scenario with `external()`.

- [x] 3.1 Add catalog markers and the `insert` statement to the PostgreSQL driver, and `insert` to the shared client.
- [x] 3.2 Add the `Insert` type, update ADR 0013 and the database example README. The canonical `openspec/specs` are synced when the change is archived, not here.
- [x] 3.3 Verify with focused tests and `bun run verify:checks`.

## Phase 4: Go checkout fixtures

**Contracts:** none public. Depends on the approval about where the example's typed schema lives.

**Tests:** `fixtures.test.ts` in `examples/go-checkout`: an invoice inserted without its identifier comes back with one, Checkout reuses it, a foreign-key violation is rejected by PostgreSQL, and the next test finds no rows. Existing checkout, lost-response and Go concurrency scenarios stay green.

- [x] 4.1 Add a `migrate` mode to the Go binary that applies `initializeDatabase` without starting a service, and declare it as `postgres({ migrate })`.
- [x] 4.2 Bind the schema and add the fixture tests and the schema check to `example:go-checkout`. Deviation from the approved option (b): a generated file cannot be imported by an example. `.tinfra/` is git-ignored, a committed copy fails `STRUCT-007`, and the root type check runs without Docker. The example therefore has a hand-written `schema.ts` and `schema.test.ts`, which compares it with what `tinfra introspect` reads after the Go migration.
- [x] 4.3 Verify with `bun run example:go-checkout` against Docker and `bun run verify:checks`.
