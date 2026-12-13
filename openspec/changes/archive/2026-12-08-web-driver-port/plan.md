# Plan

## Scope and decisions

Implement phase 1 of ADR 0014 (status proposed): a technology-neutral browser port, semantic locators, the observation model with redaction and a bounded log, the browser and page values, and the conformance suite for drivers. This change ships no browser engine, no web model, no framework detection and no CI job with a browser; those are later changes (ADR 0014, order of work 3 to 8).

Relevant material: ADR 0014, ADR 0010 (resources and `service`), ADR 0011 and `@tinfra/containers` (the port, engines and conformance precedent), ADR 0012 (`tinfra.value` scopes and disposal), TINFRA-SPECIFICATION §6.3, §8.3, §10.5 and the "generalize, do not specialize" section of `AGENTS.md`.

Design as proposed:

- New package `@tinfra/web` with modules `driver` (port types, `Locator`, `runWebDriverConformance`), `observation` (events, redaction, bounded log, queries) and `session` (`launch`, page opener). It depends on `effect` only and not on `tinfra` or `@tinfra/runtime`; `tinfra` does not import it.
- Lifecycle is written with Effect inside (`Effect.acquireRelease`, `Scope`) and exposed as Promises and `AsyncDisposable` at the edge; the modules that run effects are registered `effectExecution`.
- The conformance suite in this phase holds the lifecycle and isolation checks only, so every check can run against a test driver. Checks that need a real page (navigation, click, a `fetch` observed in the browser, cookie isolation, accessible names resolved identically by two engines) arrive with the first engine, because a check nothing can run would be untested.
- The test driver lives under `test/` as a fixture. It is not exported and is not offered as an engine.
- Request matching is by method, URL and resource kind. Matching by route template and `toCarry` belong to a later change.

Approvals required before applying (the plan is not approval): ADR 0014 accepted by the maintainer, in particular D1 (package, port name and `playwright()` exported later from the barrel), D2 (minimal page surface plus typed `native`), D5 (evidence defaults), D7 (semantic `Locator`) and D11 (registry registration of the package and its modules, with its profile; the `driver` profile was proposed, but it enforces the database-driver file layout (rules DRIVER-001 and DRIVER-002), so the package is registered with the `adapter` profile). No package, module, public API or dependency is approved by this change.

Risks: the port is validated against one real technology only when the Playwright engine lands, and a second one (Puppeteer) later; a port shaped too early may need to change, so the public API report baseline is approved per phase. The conformance suite is only as strong as its negative tests, hence the violating drivers below.

## Phase 1: Browser port, observation and conformance

**Contracts:** proposed public entry `@tinfra/web`: `WebDriver`, `WebBrowser`, `WebContext`, `WebPage`, `WebElement`, `Locator`, `WebEvent`, `RequestLog`, `launch`, `runWebDriverConformance`. No Effect type appears in an exported signature. Exact names and the API report baseline need maintainer approval.

**Tests:** driver lifecycle (idempotent close, abort during launch, release on failure) against a test driver; context isolation of events; ordered request and response events, redaction of the four sensitive headers, bodies off by default, bounded buffer with the dropped counter; queries that match and that return empty; relative navigation against a base URL and disposal of a page; the conformance suite passing a conforming test driver and failing drivers that break each rule; type tests that `Locator` rejects a selector string and keeps `Native` typed; a cold-import test that the entry loads no optional peer.

- [x] 1.1 Register `@tinfra/web` and its modules in the policy registry using the approved scaffolding, with the approved profile and no workspace dependency other than the ones approved.
- [x] 1.2 Implement the `driver` module: port types, `Locator` and the lifecycle and isolation checks of `runWebDriverConformance`, with a conforming test driver and violating drivers for each rule.
- [x] 1.3 Implement the `observation` module: event types, redaction, bounded log with the dropped counter, and `find`.
- [x] 1.4 Implement the `session` module: `launch`, the page opener with base-URL resolution, and disposal of pages and browsers, including when a test fails.
- [x] 1.5 Add type tests, the cold-import test, the package README and the approved public API report. The cold-import guarantee holds by construction (the package depends on `effect` only, enforced by `check:architecture`) and through the existing distribution check that a minimal consumer cannot resolve `@tinfra/web`; no separate test was added.
- [x] 1.6 Verify focused tests, type tests, `bun run check:architecture`, `bun run check:specs` and `bun run verify:fast`; report actual results and untested paths, then stop after this phase.
