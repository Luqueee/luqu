# Plan

## Scope and decisions

Today the CLI writes with bare `console.log` and `console.error` (`main.ts`, `commands.ts`, `bin.ts`, `kept.ts`): no levels, no color, no sign of what `tinfra test` is doing while Docker starts. The goal is a small, readable report, with the minimal scope the developer chose: the CLI only.

Decisions to approve:

1. **Library:** `consola` 3.4.2 (no dependencies, about 420 KB installed), used only inside `tinfra/cli` so the facade `tinfra` and the cold import graph never load it. It brings levels, icons, color detection and plain output without a terminal, and is configured, not wrapped. Alternatives: `picocolors` with a hand-written formatter (smaller, more code to own); `@clack/prompts` (prompts, not logging).
2. **Dependency and registry:** `consola` in `packages/tinfra/package.json`, in `bun.lock`, and in `externalDependencies` of `tooling/policies/registry.json`.
3. **Configuration:** `createConsola` with no date and the default reporter, which falls back to plain text without a terminal; `NO_COLOR` is honored by the library. One `cli/log.ts` module exports `log`.
4. **`--verbose`:** a flag accepted by every command; without it an error prints its message only, with it the stack and causes too.
5. **Library messages stay plain:** the `Kept "db" of test ...` line that a worker writes from `environment/clients/lifecycle.ts` is library code and keeps `console.error`: `tinfra` as a library does not depend on the logger. The host report of kept databases (`cli/kept.ts`) uses the logger.

Out of scope: logging inside the library or during the session (starting and releasing containers), spinners, a summary box (the runner prints its own), JSON output, log levels other than `--verbose`.

## Phase 1: the logger in the CLI

**Tests:** messages and streams captured with a reporter in unit tests; plain output when not a terminal; the error path with and without `--verbose`; `tinfra test` against a real Postgres checked by hand (start and ready lines before the runner, kept databases as a warning).

- [x] 1.1 Dependency, lock file and registry entry (approval).
- [x] 1.2 `cli/log.ts` and its use in `main.ts`, `commands.ts`, `bin.ts` and `kept.ts`.
- [x] 1.3 `--verbose` in `parse`, `usage` and `bin.ts`.
- [x] 1.4 Start and ready messages in `tinfra test`.
- [x] 1.5 Unit tests, README of the CLI, examples and `verify:checks`.
