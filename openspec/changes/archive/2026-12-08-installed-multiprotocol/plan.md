# Installed multiprotocol integration

## Scope and decisions

Exercise HTTP and real gRPC together from isolated npm and pnpm consumers of locally packed Tinfra packages. This test-only change needs no delta specification. The existing protobuf descriptor provides the wire codecs; no Go server or Kena dependency is required.

## Phase 1: Installed consumers

- [x] Pack the local package closure and install it independently with npm and pnpm, checking the lockfiles for local Tinfra archives.
- [x] Start real HTTP and gRPC services through Tinfra; verify responses and cleanup after success and failure.
- [x] Run the smoke from the existing distribution CI job, without changing release packaging.
- [x] Verify `bun run build && bun tooling/distribution/src/consumer/multiprotocol.ts` and `bun run check:specs`.
