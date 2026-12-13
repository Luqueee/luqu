# Plan

## Scope and decisions

`tinfra test` calls `host(undefined)` and acquires every resource (`packages/tinfra/src/cli/commands.ts`, `Tinfra.host` in `packages/tinfra/src/environment/tinfra.ts`), although `Tinfra.host(names)` already selects a closure and a worker already fails with `missing_resource` when the host did not acquire what a test needs (`attach` in `packages/tinfra/src/environment/session.ts`). Spec §7.3 asks to acquire known dependencies and their prerequisites.

- Decision: selection by name with `--only`, not by static analysis of test files. The tests declare their needs at run time inside worker processes; scanning them would be fragile, and a lazy host would need a channel the runners do not offer. The explicit list reuses `host(names)` and the existing `missing_resource` failure.
- Public API change (needs approval): `CommandOptions.only` in `tinfra/cli`, the `--only` flag and its usage string.
- Not in scope: resources with `suite` or `test` scope (ADR 0012, line 112) and any automatic selection.
- Risk: a test that needs an unselected resource fails at its first use, not at startup; the error names the resource and the flag.

## Phase 1: Select the resources of a run

**Contracts:** `CommandOptions.only?: readonly string[]`; `tinfra test [--runner=...] [--only=a,b] [file...]`.

**Tests:** subset hosting with a fake resource that records acquisition; unknown name rejected before acquisition; `--only` rejected on other commands; a test that needs an unselected resource fails with `missing_resource`.

- [x] 1.1 Parse `--only` in `packages/tinfra/src/cli/main.ts` and pass it to `testProjects`.
- [x] 1.2 Host only the selection (`tinfra.host(only)`) in `packages/tinfra/src/cli/commands.ts`; reject unknown names first.
- [x] 1.3 Tests for the four cases above.
- [x] 1.4 Update `packages/tinfra/README.md`, the API report (approval) and ADR 0012 notes.
- [x] 1.5 Run `bun run verify:fast` and the examples that use `tinfra test`.
