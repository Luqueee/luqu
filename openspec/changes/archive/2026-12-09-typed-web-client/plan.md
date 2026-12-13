# Plan

## Scope and decisions

Propose an injected, executable web client analogous to API and database clients, backed by the existing `@tinfra/web` driver port and reviewed generated web models. The user approved this test-facing shape as the starting public contract:

```ts
test('greets', { needs: ['site'] }, async ({ site }) => {
  const home = await site.client.open('home');
  await home.fill('name', 'Ada');
  await home.click('greet');
  expect(await home.text('greeting')).toBe('Hello, Ada!');
});
```

This describes proposed behavior, not an implemented API. Page and element identifiers are derived from the reviewed model; no test imports generated files. Clients and browser contexts are test-scoped. Both Playwright and Puppeteer implement the same port. Generation must bootstrap without the generated artifact and never start the service. SSR works without treating server-side requests as browser observations. Fixed ports remain those assigned by the application's script; an occupied port fails. No container sandbox or random port is introduced.

The existing `web-model` and `web-driver` specifications, TINFRA-SPECIFICATION §§6.3–6.4, 8.3–8.4 and 10.5, and existing architecture policy remain authoritative. ADR 0014 is draft. The precise configuration signature, generated artifact integration, resource/client scope and owner-module/public-entry impacts require a concrete design and maintainer approval before implementing; do not introduce a new package or vendor-specific port. In particular, a service-scoped client must not accidentally share a browser page across tests. The configuration loader currently loads the project before generating files, so do not solve typing by a runtime import of a missing generated model. Existing generated ownership, clean-checkout lint and architecture checks must remain intact.

## Phase 1: Typed, isolated web client

**Contracts:** The approved test-facing shape above is the target; finalize and obtain approval for the concrete configuration and public signatures before editing production code. Preserve generic driver compatibility, typed errors, cancellation, SSR and page isolation.

**Tests:** Type tests for valid and removed page/element identifiers; clean-generation bootstrap and `--check`; real browser actions, isolation and cleanup on failure; both driver conformance paths where applicable; focused tests and `bun run verify:fast`.

- [x] 1.1 Resolve and obtain approval for the exact configuration, generated typing and test-scope injection contract; identify authorized owning modules and API reports.
      The maintainer approved a generic `clientScope: 'test'` on resource bindings and `webClient({ driver, model })` from `@tinfra/web`, with generated model type registration, no model import in tests, and generation before type checking. Tinfra owns generic client lifecycle; `@tinfra/web` owns browser behavior and the existing generator owns the artifacts. The `tinfra` and `@tinfra/web` API reports require updates. Runtime artifact loading must be verified in an installed consumer rather than assuming a TypeScript loader.
- [x] 1.2 Implement model-to-client integration using existing capability boundaries, with type and behavior tests and public documentation.
- [x] 1.3 Verify clean bootstrap, type failures, both driver paths, lifecycle and the applicable project checks.

Verification on Linux x64: `bun run verify:fast` passed (192 files, 964 tests), and the real Playwright and Puppeteer engine tests passed (7 files, 58 tests). Distribution consumer smoke passed. A clean Node 24.21.0 consumer installed all 17 Tinfra packages from local archives, generated and checked its model, typechecked the injected client, ran `tinfra test` against a real Chromium page, and released the service port; an undeclared element failed type checking. Browser tests and installed-consumer smoke did not cover other operating systems.

## Phase 2: Realistic Next.js SSR example

**Contracts:** Consume the approved client through test context, not generated imports; no additional public API.

**Tests:** Install the local packed artifacts in an isolated consumer, generate and check the model, exercise actual SSR and a meaningful browser interaction, check occupied-port rejection and process cleanup, and run `bun run verify:fast`.

- [x] 2.1 Convert the Next.js example to TypeScript/TSX, add an interactive SSR flow and focused tests using the injected client, and document the clean workflow.
- [x] 2.2 Verify the documented installed-consumer flow, browser interaction, conflict and cleanup; record actual platform limits and results.

Verification on Linux x64 and Node 24.21.0: the isolated consumer installed 17 local Tinfra packages, generated and checked the model, passed three Next.js SSR and browser tests, and passed TypeScript after setting the generated Next config to `moduleResolution: bundler`. The occupied port failed with `EADDRINUSE` without stopping its existing server; the Next process released its port. Chromium's rendered interaction was inspected. Other platforms and browsers were not checked.
