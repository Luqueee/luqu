# Plan

## Scope and decisions

Run one typed HTTP test against the same executable as a local process and in a Nestlet workspace. Use Tinfra's existing `Provider` / `Lease` port and keep Compose, `ContainerRuntime`, and public provider APIs unchanged (ADR 0012 and ADR 0013).

**Prerequisite:** Nestlet's `nestlet-client-and-cli` change must deliver a versioned TypeScript library for the local host gRPC API before Phase 2 starts. Tinfra consumes the library, not the CLI or guest protocol. The library owns the wire schema, host process and socket when launched privately, workspace IDs, renewal, observation and confirmed release. Tinfra keeps its resource scopes, HTTP readiness, typed `url` output and scheduling. Use a private Nestlet host per Tinfra session, shared by that session's overlapping bindings. The CLI's shared host is not needed.

## Phase 1: Unix-socket unary gRPC in Tinfra

The approved Unix target is a general Tinfra transport capability. It does not require Nestlet, and the Nestlet library need not depend on Tinfra. TCP/TLS and the Promise surface remain unchanged.

- [x] 1.1 Integrate the Unix target into the existing client construction path. Cover target validation and call lifecycle, update the approved API report and document explicit Unix transport.
- [x] 1.2 Run the focused client tests, Node-compatible distribution/consumer check, `bun run verify:fast` and strict OpenSpec verification. Record actual platform and client versions rather than inheriting the raw Bun smoke result.

**Evidence:** The 28 focused client and descriptor-generation tests, focused type-aware lint, and `bun run test:distribution` passed. The installed-package unary Unix-socket consumer ran on Linux x86-64 under Bun 1.4.2 and Node 25.9.0 with `@grpc/grpc-js` 1.14.3. Generated URL-bound clients still accept only security options and take the TCP origin from the resource output.

`verify:fast` stopped at `generate:example:react-router`, reproduced on clean `origin/main` (`2dfbeee`). The separate unit run had 1060 passes and five failures: four Go discovery/cache/checkout failures reproduced on that baseline, and a CLI timeout passed in isolation on the feature branch.

## Phase 2: Consume the Nestlet library, then write the HTTP example

The local QEMU/KVM prototype using Nestlet `c27f08e` proved the workflow, not the final dependency boundary. Its uncommitted code remains available as reference, not as the published example or evidence for the revised phase.

- [x] 2.1 Once a compatible library artifact exists, pin it for the project-local `examples/oci-workspace-http/` example. Adapt its managed workspace lease to Tinfra's existing resource port. Remove the prototype's duplicate launcher, wire codec and lease machinery. Probe only the returned IPv4 loopback endpoint, without following redirects, before publishing `url`. Propagate observation failure and cancellation; preserve both the primary failure and unconfirmed cleanup. Import and planning do not start infrastructure.
- [x] 2.2 Run the same typed HTTP test locally and with Linux x86-64/QEMU/KVM. Exercise two concurrent sessions with distinct endpoints; releasing one must leave the other usable and both must clean up. Cover lazy planning, readiness, cancellation and explicit failure without the requested Nestlet inputs. Run focused session/resource tests, `bun run verify:fast`, strict specs and applicable §21 checks. Record the pinned client and host versions and any untested recovery paths.

**Evidence:** The example consumed the unpacked `@nestlet/client` 0.1.0 npm tarball and a release `nestlet-host` built from Nestlet `c6be3476f60900385165c168dabf807990f3e334`. Packing again with Node 24.21.0 produced the same SHA-256 recorded in the example README. No publication or Tinfra workspace dependency was required.

On Linux x86-64, Node 24.21.0 ran the same typed HTTP test locally and against QEMU/KVM. Under Bun 1.4.2, two concurrent KVM sessions advertised distinct endpoints, closing the first left the second usable, and both private host directories were removed. The configuration loaded without reading a nonexistent input; attempting to acquire it failed without falling back even with a valid local workload configured. Strict example typecheck, 39 focused provider/session tests and strict OpenSpec (20/20) passed.

`bun run verify:fast` reached `generate:example:react-router` and stopped on the previously recorded saved-observation failure on the same base. Crash recovery and real uncertain-release fault injection were not exercised in this phase; focused tests cover the adapter's error propagation.

Review before syncing or archiving the deltas. Publishing the Nestlet library, introducing a reusable Tinfra provider, and implementing a sandbox adapter are separate decisions.
