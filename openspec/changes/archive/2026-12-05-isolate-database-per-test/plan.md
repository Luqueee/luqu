# Plan

## Scope and decisions

Spec §7.3 asks that data shared across tests be isolated explicitly. The first version of this proposal (`isolatedDatabase(url)` as a plain helper) asked the user to prepare a template and to wire a value and its cleanup. The goal is the opposite: the user writes one option and maintains nothing.

```ts
tinfra.use(docker()).bind('db', postgres({ migrate: ['node', 'migrate.ts'] }), { isolate: 'test' });
```

Tinfra does the rest: one template per session (migrated with the command the user already declares for introspection), one copy per test or file, drop on close, sweep by prefix on release.

Approach, following the existing pattern of `SchemaSource` (ADR 0013): the resource says it can isolate through an optional port, so `tinfra` and `@tinfra/runtime` know nothing about PostgreSQL and `@tinfra/containers` implements it. Another database would implement the same port.

Decisions to approve:

1. **One option, no helper:** `BindingOptions.isolate?: 'test' | 'suite'`; `isolatedDatabase` is not public.
2. **Template owned by Tinfra:** migrated once per session on a private template, never on the user's `app` database, so nobody is connected to it (a copy fails while another session is connected to the template; verified on PostgreSQL 17, while 12 simultaneous copies succeeded).
3. **No escape hatches in this phase:** isolating a binding that a resource depends on, or a borrowed one, is an error (`isolation_unsupported`), not a flag. A running service would keep using the shared database, which is the opposite of isolation. Opt-ins can follow if a real case appears.
4. **Safety net:** every database carries the session prefix and the host sweeps by prefix on release; cleanup uses `DROP DATABASE ... WITH (FORCE)` (PostgreSQL 13+).
5. **New public API:** `isolate` option and `isolation_unsupported` code in `tinfra`, an optional isolation port on resources in `@tinfra/runtime`, its implementation in `@tinfra/containers`. Needs approval and API reports.

Edge cases found, with where each is handled: dependents and borrowed resources, scope rules, kill and sweep, failing migration, driver, version and privilege checks, open connections, library mode (all scenarios in the spec); identifier length (63 bytes), quoting, connection limits (`max_connections` is 100 by default; documented, not solved), size of the template (copies get slower as it grows), roles and global objects (not copied), debugging a failed test (the database is dropped; a `keep` option can follow) and secrets in messages (never logged).

Out of scope: resources with their own `suite` or `test` scope (a service per file), schema-per-test, transaction rollback, databases other than PostgreSQL, automatic selection of the template, escape hatches for services and borrowed servers.

## Phase 1: the isolation port and the `isolate` option

**Contracts:** `BindingOptions.isolate`; optional isolation port on `Resource` in `@tinfra/runtime`; `isolation_unsupported`.

**Tests:** with a fake resource that records `prepare`/`fork`/`release`: one fork per test or file, release on failure and on kill (sweep), planning errors for dependents, borrowed resources and scope rules, library mode.

- [x] 1.1 Define the port in `@tinfra/runtime` and the `isolate` option in `tinfra`.
- [x] 1.2 Validate at planning: dependents, borrowed, scope rules.
- [x] 1.3 Prepare in the host (or in-process in library mode), fork per scope, release and sweep.
- [x] 1.4 Tests with the fake resource; API reports (approval).

## Phase 2: PostgreSQL

**Contracts:** `postgres()` implements the port; no new exports.

**Tests:** unit tests with a fake `pg` client for SQL, names and checks (driver, version, privilege); Docker-backed tests, run by hand like `example:containers`, for isolation, the template, concurrency, a failing migration and a killed worker.

- [x] 2.1 Implement prepare, fork, release and the start checks in `packages/containers/src/drivers/postgres/`.
- [x] 2.2 Tests, then an example in `examples/database` or `examples/containers`.
- [x] 2.3 Update `packages/containers/README.md`, ADR 0013 and run `bun run verify:fast` and the container examples.
