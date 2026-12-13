# Plan

## Scope and decisions

Add a self-contained, user-facing Next.js SSR example demonstrating the existing Tinfra public APIs together; do not change product behavior, package boundaries or public APIs. The implemented `web-driver`, `web-model`, `source-discovery` and `agent-kit` specifications remain authoritative; ADR 0014 is a draft and does not override them. This is an example and verification change, so it has no behavioral delta.

Use the supported Next.js 15.5.9 App Router subset, an explicitly installed Playwright peer and Chromium, and a reviewed JSON web contract. Tinfra starts and stops the application using the fixed port in its start script; an occupied port must fail rather than reuse another application. Generate the typed web model before running a browser test through `tinfra test`. The test must use the generated semantic locator and demonstrate server-rendered output. Static discovery and live observation are evidence only, not automatic changes to the contract; SSR-side requests are not browser observations.

The user asked for a real installed-consumer exercise. Install packed Tinfra artifacts into an isolated consumer, verify its lockfile resolves the local tarballs and the necessary dependency closure rather than registry copies, and run the actual example with Next.js, Vitest, the browser peer and a browser binary. Follow the established distribution smoke pattern; do not add a permanent CI job, a package boundary, or an isolation framework. Pin only dependencies needed by the example. Do not claim compatibility beyond the versions or platforms exercised.

## Phase 1: Complete SSR example

**Contracts:** No public API or runtime behavior changes. The example uses `service`, the existing web source, `launch(playwright())`, and a scoped page value; `@tinfra/kit` is not a runtime dependency.

**Tests:** Run generation and `--check`, launch the real Next.js SSR app through Tinfra on its configured fixed port, exercise the generated locator in a real browser, verify the expected rendered content and successful process cleanup. Exercise the occupied-port failure and prove it does not reuse an existing server. Verify a clean installed consumer with local packed artifacts and the example's documented commands. Run the relevant focused checks and `bun run verify:fast`.

- [x] 1.1 Add the minimal Next.js App Router application, reviewed web contract, Tinfra configuration and browser test, following existing example conventions. Document installation, generation, execution, fixed-port conflict, prerequisites, and SSR observation limitations; include the example in the examples index.
- [x] 1.2 Verify the complete documented flow in an isolated npm consumer installed from local packed artifacts, including generated model, real SSR/browser test, fixed-port conflict and cleanup. Run focused applicable checks and `bun run verify:fast`; record commands, results and platform limits.

Verification: on Linux x64 with Node 24.21.0, `bun run build:clean` and `bun tooling/distribution/src/consumer/smoke.ts <pack-dir>` passed. An isolated npm installation resolved all 17 Tinfra packages from those local archives; `npx playwright-core install chromium`, `npx tinfra generate site`, `npx tinfra generate site --check`, and `npx tinfra test home.test.ts` passed. The port was free after the test. With an existing server on port 3100, `npx tinfra --verbose test home.test.ts` failed with `EADDRINUSE` and the existing server continued responding. `bun run verify:fast` passed (191 test files, 957 tests). Playwright used its Ubuntu 24.04 fallback on this Linux distribution; other operating systems and browsers were not tested.
