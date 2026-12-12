# Plan

## Scope and decisions

Run one real HTTP service from a verified local OCI layout in a Nestlet workspace and drive it with Luqu's existing typed HTTP test. The same test also runs against the same application as an ordinary local process. Nestlet owns the VM and its disk; Luqu owns the resource lease, HTTP readiness and test scheduling. This is additive and opt-in.

- **Existing ports.** `packages/runtime/src/resources/model.ts` already exposes `Provider`, `Lease`, cancellation and serializable outputs. A project-local provider value uses that port unchanged; the existing local `service()` is the independent provider for the same HTTP test. Do not implement `ContainerRuntime`: Nestlet v1 does not pull, build or mount host paths on demand. Leave Compose delegated to `docker compose` as specified by ADR 0013. Follow ADR 0012 and specification §7.2–7.4 for ownership and scopes.
- **Reusable transport.** The current `grpcJs` factory in `packages/clients/src/client/create.ts` accepts only an HTTP(S) origin. Propose a mutually exclusive Unix-socket target (`socketPath`, explicit `security: { kind: 'insecure' }`) in the existing `GrpcClientOptions`. Reuse the pinned `@grpc/grpc-js` dependency and existing call/status/deadline/cancellation machinery; do not special-case Nestlet in the client or reproduce HTTP/2 framing. Keep absolute-path validation and reject mixed TCP/TLS configurations. Private launcher permissions authorize access to the local socket, not arbitrary local callers. Nestlet's Bun smoke proved the raw Bun HTTP/2 transport, not Luqu's pinned `grpc-js` integration.
- **Versioned inputs.** Target `nestlet.host.v1.Workspaces` at Nestlet revision [`c27f08e`](https://github.com/Luqueee/nestlet/commit/c27f08e8389f3a6267cf36c0f1ce4cd69b1306f0), including `Start`, `Inspect`, `Renew` and `Release`. Use the descriptor emitted from that build as an explicit fixture input; verify its identity and use the existing protobuf descriptor/codec path, not a second hand-written schema or the guest protocol. The operator supplies the executable, descriptor, controlled guest assets and local image layout. No implicit downloads, source checkout lookup, artifact publication, or infrastructure acquisition during import, generation or planning.
- **Launch and ownership.** Start one `nestlet-host` lazily per session in an owned private directory (`0700`, config `0600`, control socket `0600`). Share that launcher across overlapping bindings in the same session and keep control handles out of worker outputs. Launch directly, without a shell. Generate the workspace UUID before `Start`; on an uncertain reply use `Release` for that same UUID with an independent cleanup deadline, not another `Start`. Register the lease as soon as the accepted start returns. Renew during acquisition and application readiness as well as tests. End renewal when release begins; wait for `RELEASED` and preserve both the primary failure and cleanup failure. Close and stop the launcher only after its owned workspaces are confirmed released. If that cannot be confirmed, retain actionable owner/workspace diagnostics and do not kill a still-live host underneath its VMs; the host lease can expire, but Luqu must not claim recovery. No host-restart retry or adoption of borrowed workspaces.
- **Readiness and typed output.** A `RUNNING` workspace is not an application-ready service. Validate the returned IPv4 loopback endpoint and port before an HTTP probe; do not follow redirects off that endpoint. The provider publishes only the `url` string through the lease. Report confirmed application exit or observation failure via `Lease.failed`; keep secrets, raw replies and env values out of diagnostics. Only Linux x86-64/QEMU/KVM and trusted inputs are in scope. This is not a security sandbox, an image builder, a generic command runner, or a backend for the separately proposed `sandbox-environments` port. Nestlet's host v1 does not implement that proposal's arbitrary exec, service-in-existing-sandbox or image workflow contracts.

**Approvals:** The maintainer approved the additive Unix-target API and its API report for phase 1. The project-local example location and pinned descriptor inputs still need approval before phase 2. This plan approves no new package, module registry entry, exported provider factory, runtime dependency, or policy exception. If the example cannot fit existing approved boundaries, stop for a boundary decision rather than putting the adapter in the core or disguising it as a container engine.

## Phase 1: Unix-socket unary gRPC in Luqu

**Contracts:** Extend the existing client options with the explicit Unix target after approval. Keep the existing TCP/TLS behavior and Promise surface. No Nestlet-specific public type or dependency.

**Tests:** Real local unary socket round trip with the pinned client under Bun and the built Node ESM consumer; gRPC non-OK status, deadline, cancellation, disposal, invalid socket or mixed options, and unchanged TCP/TLS cases.

- [x] 1.1 Integrate the Unix target into the existing client construction path. Cover target validation and call lifecycle, update the approved API report and document explicit Unix transport.
- [x] 1.2 Run the focused client tests, Node-compatible distribution/consumer check, `bun run verify:fast` and strict OpenSpec verification. Record actual platform and client versions rather than inheriting the raw Bun smoke result.

**Evidence:** The 28 focused client and descriptor-generation tests, focused type-aware lint, and `bun run test:distribution` passed. The installed-package unary Unix-socket consumer ran on Linux x86-64 under Bun 1.4.2 and Node 25.9.0 with `@grpc/grpc-js` 1.14.3. Generated URL-bound clients still accept only security options and take the TCP origin from the resource output.

`verify:fast` stopped at `generate:example:react-router`, reproduced on clean `origin/main` (`2dfbeee`). The separate unit run had 1060 passes and five failures: four Go discovery/cache/checkout failures reproduced on that baseline, and a CLI timeout passed in isolation on the feature branch. No checks were disabled and no unrelated files were fixed.

## Phase 2: Nestlet-backed HTTP resource in a Luqu session

**Contracts:** A project-local implementation of the existing `Provider` / `Lease` port; normal typed `url` binding and existing HTTP client. No changes to the Luqu core, runner, Compose or Docker engine contracts.

**Tests:** Controlled transport tests for startup ownership, no duplicate host or workspace on concurrent acquisitions and ambiguous replies, renewal while preparing and probing, readiness versus a start acknowledgment, post-readiness failure, cancellation before/after acquisition, and preservation of the first error plus release failure. Exercise two real concurrent sessions with the pinned Nestlet/KVM fixture; run the same HTTP contract test against the local process and Nestlet and confirm both leases release their own resources.

- [ ] 2.1 Implement the project-local provider, scoped launcher and typed fixture after approval. Add focused tests and instructions for supplying a matching executable, descriptor, guest assets and image; keep the KVM run opt-in and fail explicitly if it is invoked without prerequisites.
- [ ] 2.2 Verify the documented example with QEMU/KVM, including parallel sessions, URL readiness and release; run focused resource/session tests, `bun run verify:fast` and applicable checks from specification §21. Report recovery and platform limits separately from tested behavior.

## Workflow follow-up

- Review the completed slices before syncing and archiving the deltas. Distribution of a reusable Nestlet provider and adaptation to a future sandbox port are separate decisions.
