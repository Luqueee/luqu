# Plan

## Scope and decisions

Registers in `openspec/specs/` behavior that already shipped and was never specified: stable `TinfraError` codes and per-binding readiness deadlines (#42), nested session, suite and test scopes (#43), readiness probes and pull policy of container resources (#42), the provider-port `{ signal }` options object (#49), `tinfra test <file>...` (#51), and the Compose and code equivalence of ADR 0013 point 8 (#48).

- Every requirement describes implemented behavior; none proposes a new one. No code, public API, package boundary or policy changes, so no approval is needed beyond reviewing the specs.
- Already specified and left alone: source-backed contract generation, generated OpenAPI ownership and the removal of the legacy configuration (`contract-compilation`, `local-projects`).
- Not registered because it is not observable behavior: the API report rollup, the parallel CI checks and the external runner fixes (tooling). `use(plugin)` is left out until its contract is read and written down on purpose.
- Risk: the specs were written from the source and tests, not from new runs; a scenario that a test does not cover is only as accurate as the source reading.

## Phase 1: Register the shipped contracts

**Contracts:** no public changes; delta specs for `environment-lifecycle`, `container-infrastructure` and `local-projects`.

**Tests:** the behavior is already covered: `packages/runtime/test/execution/session.test.ts`, `packages/tinfra/test/environment/`, `packages/containers/test/`, `packages/adapters/compose/test/importer/equivalence.test.ts` and `packages/tinfra/test/cli/test-files.test.ts`.

- [x] 1.1 Write delta specs for the three capabilities.
- [x] 1.2 Validate the change with `openspec validate register-implemented-contracts --strict` and `bun run check:specs`.
- [x] 1.3 Review the specs; the maintainer asked to archive after the review.
