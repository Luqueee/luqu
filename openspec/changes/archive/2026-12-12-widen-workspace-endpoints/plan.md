# Plan

## Scope and decisions

Widen the workspace runtime port so a remote sandbox can implement it (ADR 0016, amending ADR 0015). The endpoint becomes an origin, `failed` becomes optional, and per-request credentials stay out of scope. Only the Nestlet runtime changes. The E2B runtime is a separate phase after the SDK's behavior is confirmed.

## Phase 1: Widen the port

- [x] 1.1 `WorkspaceEndpoint` as `{ url }` with the HTTPS/loopback rules, optional `failed`, the shared endpoint check in readiness and conformance, and the Nestlet mapping from `{ host, port }`.
- [x] 1.2 Tests for an https endpoint, six refused endpoints, a runtime without `failed`, and the conformance suite rejecting a refused endpoint; updated API baseline and package README; ADR 0016 and the ADR 0015 amendment.
- [x] 1.3 Verify with the Nestlet runtime against QEMU/KVM: conformance suite, the example locally and on KVM, and the two-session smoke.

## Phase 2: Prove the port with a second runtime

- [x] 2.1 A Docker runtime in `packages/workspaces/test/runtime/docker.test.ts` passes the conformance suite against a real Docker engine and serves HTTP, without changing the port.
- [x] 2.2 Record in ADR 0016 that the E2B runtime was dropped because the service is paid, and what a future remote runtime must check.
