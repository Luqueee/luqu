# Fresh resources

## Scope and decisions

Redis, Valkey and Dragonfly have no cheap way to give a test private data that a service under test also sees: logical databases cap concurrency at 16, fail in cluster mode and copy per key (the `keyvalue-isolation` idea was dropped for that). The boring answer is a new server per scope: they start in milliseconds. The environment already starts resources per scope when they depend on an isolated binding (`ScopedPlan.deferred`, `startScoped`), so this is the same mechanism with a different trigger, and it is not specific to Redis: any resource Tinfra starts can be `fresh` (a service, a queue, a database when its start-up cost is acceptable).

Delta spec: `environment-lifecycle` (added requirements). A proposal approves no API, package or policy change: "Needs approval" waits for the maintainer.

**Design.**

- `BindingOptions.fresh?: 'test' | 'suite'` and `Resource.fresh` set by `bind`, next to `isolate`.
- `scopedPlan`: a resource with `fresh` is added to `deferred` with that scope, so `shared` excludes it and `startScoped` acquires it in each scope; `dependencyScope` already makes its dependents deferred. `checkIsolation` gains the refusals of the spec (borrowed, `isolate`/`keep` together).
- `withClients` already builds the client of a deferred owned resource per scope (the `entry.isolate` guard only skips isolated ones), so `store: true` works with no change; tests prove the client closes before release.
- No change in `@tinfra/runtime` ports, drivers or containers. `tinfra` only.
- Concurrency is bounded by the existing acquisition limit; there is no pool, so N parallel tests start N servers.

**Needs approval (decisions pending):**

1. The option name and values: `fresh: 'test' | 'suite'`. Alternatives: `restart`, `scope`. Recommended: `fresh`.
2. Whether `fresh` applies to every owned resource (recommended: yes, not only stores).
3. New public surface: `fresh` in `BindingOptions` (API report of `tinfra`).

**Risks.** Cost: one container per scope, so a suite of hundreds of tests pays hundreds of start-ups; `suite` is the cheaper choice. Many parallel tests mean many containers at once (memory, ports); the acquisition limit is the only bound. Start-up time of a database that needs a migration makes `isolate` the better tool for relational stores, which the docs must say.

## Phase 1: The option and the plan

- [x] 1.1 Add `fresh` to `BindingOptions`, `Resource` and `bind`, and the planning rules and refusals.
- [x] 1.2 Tests: a fake resource started per test and per suite, dependents restarted, release on failure, refusals, client disposed before release.
- [x] 1.3 Verify with `verify:checks`, unit tests, distribution consumer coverage and the API report of `tinfra`.

## Phase 2: Real servers and documentation

- [x] 2.1 `examples/cache` uses `fresh: 'test'` and proves two tests see different servers on Docker (Redis, Valkey, Dragonfly).
- [x] 2.2 Document it in the `tinfra` and containers READMEs, including when to prefer `isolate`.
