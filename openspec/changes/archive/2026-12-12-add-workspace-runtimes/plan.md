# Plan

## Scope and decisions

Replace the example-owned Nestlet provider with a reusable `@tinfra/workspaces` package (maintainer-requested fifth workspace; the first design was a `tinfra/workspaces` subpath). It implements Tinfra's existing `Provider` / `Lease` port and does not pretend to be a `ContainerRuntime`: Nestlet's client has no image builds or bind mounts. Technologies are values: `workspaces(runtime)` knows no vendor, and `nestlet()` is one adapter exported beside it. Another runtime needs no change in Tinfra.

The package depends only on `tinfra` (`Provider`, `Lease`, `Resource` types). It uses the `cli` profile, the only one whose policy allows a dependency on the facade, as `@tinfra/kit` does. `tinfra` itself neither depends on it nor on the Nestlet client.

Connection sharing and cleanup are written by hand rather than with Effect scopes, a deliberate exception to the Effect guideline: `acquireRelease` finalizers cannot fail, and the contract needs the primary and cleanup failures reported together. Readiness polling uses Effect inside a registered execution boundary.

## Phase 1: Runtime port, factory and conformance suite

- [x] 1.1 Port (`WorkspaceRuntime`, `WorkspaceConnection`, `WorkspaceInstance`), `workspaces(runtime)` with session-shared connection, readiness and combined cleanup errors; migrate the example provider's tests.
- [x] 1.2 `runWorkspaceRuntimeConformance` with its own tests.

## Phase 2: Nestlet runtime and example

- [x] 2.1 `nestlet(options)` over `@nestlet/client` 0.1.1, an optional peer and dev dependency.
- [x] 2.2 Rewrite `examples/oci-workspace-http` on the public API without Effect or lifecycle code; update its README and the package README.

## Phase 3: Verify

- [x] 3.1 Run the Nestlet runtime through the conformance suite on QEMU/KVM, the example locally and on KVM with two concurrent sessions, `check:architecture`, `check:api`, `check:specs`, distribution and unit tests. Record what was not exercised.

**Evidence:** Linux x86-64, Node 24.21.0, Bun 1.4.2, Go 1.27.4, `@nestlet/client` 0.1.1. `nestlet()` passed the four conformance checks against a real QEMU/KVM host. The same typed HTTP test passed as a local process and in KVM through `workspaces(nestlet(...))`; two KVM sessions used distinct endpoints and the second stayed usable after the first was released. Without either input variable the project fails with an explicit message. 13 focused tests (10 migrated provider tests, 3 conformance-suite tests), `format:check`, `check:architecture`, `check:specs`, `check:api`, `tsc --noEmit`, `oxlint --type-aware --deny-warnings .` and `test:distribution` (cold Node and Bun consumers, typed consumer) passed.

`verify:checks` stops at `generate:example:react-router` (saved-observation failure), reproduced on clean `origin/main` `daf9141`. `test:unit`: one failing suite, the Dragonfly conformance (`The server did not become ready`), unrelated to this change and not investigated. Not exercised: host crash recovery and a real uncertain release; only the adapter's error propagation is covered by tests. The Nestlet client is not exercised by the distribution smoke beyond loading `nestlet()` lazily.

## Phase 4: Package and host file

- [x] 4.1 Move the runtime from `tinfra/workspaces` to the `@tinfra/workspaces` package; `tinfra` no longer carries it or the Nestlet peer. `nestlet(source)` also takes the path of a host JSON file, which removes the example's `host.ts`.

**Evidence:** The example passed locally, on QEMU/KVM and in the two-session smoke with `nestlet(process.env.TINFRA_NESTLET_INPUT)`; a missing file fails at acquisition, not at load. 17 package tests, `check:architecture`, `check:api`, `check:specs`, `tsc`, `oxlint` and `test:distribution` (cold consumers install the new archive) passed. `test:unit` had one failure in `tests/projects/methods/fastify.test.ts` caused by a missing Vitest cache file during the parallel run; the file passed when rerun alone.
