# Reorganize the runtime package

## Scope and decisions

`@tinfra/runtime` has grown by accretion. A reorganization with **no observable behavior change** (`skip_specs`): the public root exports stay identical, so `bun run check:api` must report no drift. Applies "Generalize, do not specialize" and the module limits of `AGENTS.md`. A proposal approves no new module, edge or exception.

What is wrong today (observed in `packages/runtime/src`):

| Problem                                                                                                                   | Evidence                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `resources` mixes the core model with database concerns                                                                   | `schema.ts` (column and table types, `Row`, `Where`, `Key`, `isRow`, `SchemaSource`, `RelationalClient`) and `driver.ts` sit next to `model.ts`, `reference.ts` and `errors.ts`                                                        |
| Database behavior is scattered across three modules                                                                       | types in `resources`, the shared client in `execution/database/` (a private directory added only because `execution` already holds the 8 files the limit allows), isolation lifecycle in `execution/isolation.ts`                      |
| The pure core depends on a concrete capability                                                                            | `resources/model.ts` imports `ContainerRuntime` from `containers` (the `Capabilities` type), which is why the registry has an edge `resources → containers`                                                                            |
| Provider code is split by accident                                                                                        | the container provider and `external` live in `providers`; the process provider lives in `processes`; `readiness.ts` (`httpReady`, `tcpOpen`, `waitUntil`) lives in `providers` but `processes` imports it, so `processes → providers` |
| `execution` is at its file limit and mixes concerns                                                                       | session engine, errors, race helper, sweep, isolation preparation and now a database client                                                                                                                                            |
| The root `index.ts` is one flat list of ~55 names with no grouping, and the README only describes services and containers | `src/index.ts`, `README.md`                                                                                                                                                                                                            |

Proposed module map (module → responsibility → depends on):

```
resources   pure   Resource, Provider, Lease, Ref, errors                      → (nothing)
graph       pure   plan, select                                               → resources
execution   effect session engine, isolation lifecycle, sweep                 → resources, graph
databases   effect schema types, driver port, shared client, schema source,
                   driver conformance                                         → resources
containers  effect container port, conformance, build, owner, sweep           → (nothing)
providers   effect container provider, external, readiness                    → resources, containers
processes   effect service provider                                           → resources, providers
```

Decisions that need the maintainer:

1. **New module `@tinfra/runtime/databases`** (registry entry, entry point `src/databases/index.ts`, `effectExecution`). It is a capability, not a vendor, and its second user is the in-memory driver of the conformance suite.
2. **Break `resources → containers`.** Options: (a) `Capabilities` becomes an open record that `containers` narrows with a helper; (b) keep the edge and document it. Recommended: (a), but it changes the type of `AcquireContext.capabilities`, which is public, so it is the only item here that may show in the API report.
3. **Move `readiness.ts`** to its own module only if a third user appears; until then keep `processes → providers` and document it. Recommended: do not add a module for it.

Out of scope: renaming public exports, merging `processes` into `providers`, splitting `session.ts` (260 lines, under the limit).

## Phase 1: Extract `databases`

**Contracts:** none public; root exports unchanged.

**Tests:** existing runtime tests move with their code; `check:api` reports no drift.

- [x] 1.1 Register `@tinfra/runtime/databases` and its edges; move `resources/schema.ts`, `resources/driver.ts` and `execution/database/*` into it; leave `Isolation` in `resources`.
- [x] 1.2 Update the root `index.ts` to re-export from the new module, and `@tinfra/containers` and `tinfra` imports if they resolve by module.
- [x] 1.3 Verify with `bun run check:architecture`, `check:api`, the runtime, containers and tinfra tests, and `bun run verify:fast`.

Applied with these approved changes to the plan: the relational family lives in `databases/relational/` (a `keyvalue/` sibling comes with the first key-value store); the public names became `Relational*` (`RelationalDriver`, `RelationalConnection`, `RelationalClient`, `relationalClient`, `relationalSchemaSource`, `runRelationalDriverConformance`) and `ContainerResourceSpec.driver` became `relationalDriver`; `databases` depends on no module and `resources` imports only its types; and `processes` moved under `providers/processes` because `packages/runtime/src` allows at most 6 child directories.

## Phase 2: Decouple the core from containers

**Contracts:** possibly `AcquireContext.capabilities` (decision 2).

**Tests:** type tests that a container resource still reads its runtime from `capabilities`, and a resource without containers does not import them.

- [x] 2.1 Decide the option for `Capabilities`. Option (b) was taken, against the earlier recommendation: the edge is type-only and one-way, and the ways to drop it (module augmentation of `Capabilities`, or an open record) either make the published `.d.ts` depend on a side-effect import or lose the typed `capabilities.containers` that `tinfra` and the container provider read. The edge stays and is documented in the README.
- [x] 2.2 Verify with the architecture, API and type checks.

## Phase 3: Document the map

**Contracts:** none.

- [x] 3.1 Group `src/index.ts` by module and add the module map and its dependency direction to `packages/runtime/README.md`.
- [x] 3.2 Verify with `bun run format:check` and `bun run check:architecture`.
