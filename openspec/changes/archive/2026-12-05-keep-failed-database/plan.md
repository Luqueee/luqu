# Plan

## Scope and decisions

Isolating tests (change `isolate-database-per-test`, archived) drops each private database when its test ends, so a failing test leaves nothing to inspect. `keep: 'on-failure'` keeps the database of a failed test and lets the developer connect to it.

No change to `Runner` is needed: `runScoped` already executes the test body, so Tinfra knows when it throws and closes the scope with the exit of that run.

Decisions to approve:

1. **One value:** `keep: 'on-failure'` next to `isolate`. For `'suite'`, the copy is kept if any test of the file failed. Always-keep is not offered.
2. **Failure comes from Tinfra, not from the runner:** scopes get `close(options?: { failed?: boolean })` (public); the test wrapper closes with the failure. A runner timeout that abandons the body is not detected (documented).
3. **Port:** `Fork.keep?(): string` on a copy (no I/O: it describes how to reach it, and Tinfra then skips `release`); `Fork.kept?(): Promise<readonly string[]>` on the prepared resource (what remains, for the host); `Session.kept()` in `@tinfra/runtime`; `Host.kept()` in `tinfra`.
4. **Host waits on Enter** only when stdin and stdout are a TTY; otherwise it lists and releases. No flag, no environment variable.
5. **Credentials are printed:** the kept URL includes the password of the session's own container (`tinfra` by default), written to standard error only for bindings that opted in.

Edge cases: `keep` without `isolate` and resources that cannot keep fail at planning; databases of workers that died are listed as left behind and removed with the session; Ctrl-C while waiting releases; skipped tests are not failures; a runner that times out a test is not detected.

Out of scope: always-keep, other databases, keeping the template, a `tinfra` command to reconnect to a finished session.

## Phase 1: failure, `keep` and the port

**Contracts:** `BindingOptions.keep`; `Scope.close(options?)`; `Fork.keep?`, `Fork.kept?`; `Session.kept()`; `Host.kept()`.

**Tests:** with a fake resource: failed test skips `release` and reports; passing test releases; suite kept when any test failed; `keep` without `isolate` and without port rejected; `kept()` lists what remains; `close({ failed })` on manual scopes.

- [x] 1.1 `keep` option, planning errors and the port in `@tinfra/runtime` and `tinfra`.
- [x] 1.2 `close({ failed })`, the test wrapper and keeping a failed copy.
- [x] 1.3 `Session.kept()` and `Host.kept()`.
- [x] 1.4 Tests with the fake resource; API reports (approval).

## Phase 2: PostgreSQL and `tinfra test`

**Tests:** unit tests with a fake `pg`; `tinfra test` against a real Postgres with a failing test (kept, listed, then removed), a passing one and a non-interactive run, run by hand.

- [x] 2.1 `keep` and `kept` in `postgresIsolation`: the kept database is not dropped by the copy's release but still by the final sweep, after the wait.
- [x] 2.2 `tinfra test` lists kept databases and waits for Enter on a TTY.
- [x] 2.3 Example, README of `@tinfra/containers` and run `verify:checks`, the examples and Docker scenarios.
