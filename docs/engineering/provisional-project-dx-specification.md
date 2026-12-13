# Provisional specification: project configuration and testing DX

**Status: discussion draft, not approved for implementation.** This document records proposed developer experience, alternatives, constraints and open decisions. It does not replace the [behavior specifications](../../openspec/specs/), [product and engineering baseline](../specification/TINFRA-SPECIFICATION.md), accepted ADRs, architecture policies or the existing public API. All proposed package names, functions, commands and examples below are illustrative unless identified as existing. Do not treat this document as approval to implement future resources or change an API baseline.

## 1. Goals and non-goals

Tinfra tests systems written in any language. A user should be able to start with a single HTTP request, add a manual contract, import OpenAPI, and eventually compose API, database and browser resources without adopting every feature. The preferred common path uses ordinary TypeScript and Promises, with no Effect knowledge, custom test runner, mandatory contract, generated code or project configuration for basic raw or manual HTTP.

Optimize the interface the user writes, not the amount of infrastructure hidden behind it. Keep independent seams for source formats, contracts, HTTP execution, resource lifecycle and test-runner integration. Zod is an example of a Standard Schema implementation, not a required Tinfra dependency. An arbitrary Standard Schema can support execution without being introspectable or serializable.

This draft does not authorize implementation of PostgreSQL, browser automation, a resource scheduler, remote imports, a Vitest plugin or a new generator. These capabilities are design targets, not claims about the current repository.

## 2. Current friction

The existing HTTP API uses `http.client`, `http.define`, and named calls such as `client.call('getUser', input)`. An operation may need both a default `response` and status-specific `responses`; the current generated client exposes deterministic hash-partitioned operation paths such as `operations/e/2/getUser`. Those paths leak an implementation detail into user imports. The current adapter already supports manual Standard Schema contracts, and the optional compiler implements a documented OpenAPI subset. See the [HTTP adapter README](../../packages/adapters/http/README.md) and [compiler README](../../packages/compiler/README.md) for actual behavior.

Earlier sketches of imports from `.tinfra/vitest` or `tinfra/project` were illustrative, not implemented, and are not the preferred user experience. The maintainer prefers ordinary Vitest imports and no Tinfra import in individual tests.

## 3. Proposed HTTP interface

### 3.1 Raw access

```typescript
import { http } from 'tinfra/http';

const api = http.client('http://localhost:3000');
const response = await api.get('/health');
```

This would be a proposed simpler construction form. It must remain usable without a compiler, code generation or a project configuration.

### 3.2 Manual contracts and named calls

```typescript
import { http } from 'tinfra/http';
import { z } from 'zod';

const user = z.object({ id: z.string(), name: z.string() });
const failure = z.object({ message: z.string() });

const api = http.client('http://localhost:3000', {
  getUser: http.get('/users/:id', {
    responses: { 200: user, 404: failure },
  }),
  createUser: http.post('/users', {
    body: z.object({ name: z.string() }),
    responses: { 201: user },
  }),
});

const found = await api.getUser({ id: '123' });
const created = await api.createUser({ name: 'Ada' });
```

The proposed client exposes operations as typed functions, rather than looking them up with string-based `call`. A simple literal route can infer the names of required path parameters as strings, subject to a deliberately defined route grammar and runtime validation. An explicit path schema can express additional constraints such as UUID validation. This shortcut cannot infer semantic identifiers, constraints, or unsupported route syntaxes.

A single input location may be passed directly; when several locations exist, keep them distinct:

```typescript
await api.updateUser({
  path: { id: '123' },
  query: { notify: true },
  body: { name: 'Ada' },
});
```

Path, query, header and body fields can have identical names and must not be merged ambiguously. Changing an operation from one location to several changes its invocation shape; treat that as a potentially breaking contract change. Input optionality comes from schema input types. Do not fabricate type safety for widened or dynamic contracts whose required locations or operation keys are unknown. Preserve separate schema input, wire and decoded output representations, including asynchronous transformations; never assume a transform is reversible.

### 3.3 Convenience, result and raw modes

```typescript
const user = await api.getUser({ id: '123' });
const result = await api.getUser.result({ id: 'missing' });
const exchange = await api.createUser.raw({ name: 42 }, { validateRequest: false });
```

- The convenience call returns validated successful data and throws documented typed errors for failures.
- `result` returns status-aware, discriminated declared successes and failures. Undeclared status and invalid or malformed responses must not be represented as valid declared data; whether they throw or use a separate result discriminator is an open decision.
- `raw` exposes HTTP response and bounded body evidence plus validation results. Bypassing request validation must be explicit; serialization and platform restrictions still apply. An explicit byte-body capability for malformed JSON is a separate proposal, not supported merely by skipping validation.

All modes must share the same execution engine. Cancellation, response limits, media type errors, malformed JSON, declared errors and transport failures remain distinguishable. No automatic retry of requests.

### 3.4 Client extension

`extend` should return a new client without mutating its parent:

```typescript
const api = http.client('http://localhost:3000');
const admin = api.extend({
  headers: { authorization: `Bearer ${adminToken}` },
});
const users = admin.extend({
  operations: {
    getUser: http.get('/users/:id', { responses: { 200: user } }),
  },
});

const found = await users.getUser({ id: '123' });
```

Extensions should preserve inherited operation inference and support dynamic credential providers where necessary. Header merging is case-insensitive; operation and client-owned method name collisions must be diagnosed, not silently overwritten. Define interceptor ordering explicitly: modifications to requests must be followed by final validation of the values sent. Response mutation, observability hooks, cancellation and ownership also need precise ordering and tests. Redact credentials and prevent unintended credential forwarding through redirects. Hooks are optional, not part of the basic path.

### 3.5 Alternative considered

A request-first interface such as `api.request('GET', '/users/:id', { path: { id: '123' } })` resembles the protocol but repeats paths and methods and couples tests to route changes. It remains useful for raw access. Named calls are recommended for reusable contracted operations. Collision policy and the consistency cost of switching between flat and structured inputs require maintainer review before freezing this interface.

## 4. Project composition

The product and engineering baseline proposes `tinfra.config.ts` as a declarative composition root. The following illustrates a future managed project; none of these additional resource factories is claimed to exist:

```typescript
import { defineProject } from 'tinfra';
import { http } from 'tinfra/http';
import { postgres } from 'tinfra/resources';
import { web } from 'tinfra/web';

const db = postgres({ id: 'db', image: 'postgres:17' });
const api = http.service({
  id: 'api',
  run: { command: ['go', 'run', '.'], cwd: './backend', port: 8080 },
  env: { DATABASE_URL: db.url },
  contract: http.openapi('./backend/openapi.yaml'),
  ready: { type: 'http', path: '/health' },
});
const frontend = web({
  id: 'frontend',
  run: { command: ['bun', 'run', 'dev'], cwd: './frontend', port: 3000 },
  env: { API_URL: api.url },
});

export default defineProject({ db, api, frontend });
```

Factories should create immutable descriptions and typed symbolic references, not start processes or access a network. `db.url` and `api.url` are resolved only within a resource session. User configuration is trusted executable TypeScript; Tinfra cannot guarantee arbitrary imported code is side-effect-free or sandboxed.

Managed resources are acquired, made ready and released by their owner; borrowed resources represent existing systems and must not be stopped, deleted, reset or migrated by default. Configuration evaluation, validation, static generation and planning must not acquire infrastructure. Implement ownership, isolation, partial-acquisition cleanup, timeouts and cancellation before claiming resource lifecycle support. Avoid implicit shell execution and accidental mutation of remote environments.

Manual and raw clients remain independently usable without this file. Existing third-party clients can be bound explicitly in future; their ownership and release policy must be explicit, and an opaque client does not automatically gain contract validation.

## 5. Vitest integration proposal

### 5.1 User-facing shape

Configure a proposed plugin once:

```typescript
// vitest.config.ts
import { defineConfig } from 'vitest/config';
import { tinfra } from '@tinfra/vitest';

export default defineConfig({ plugins: [tinfra()] });
```

Tests keep importing ordinary Vitest. Tinfra resources are namespaced to reduce collisions:

```typescript
import { test, expect } from 'vitest';

test('creates a user', async ({ tinfra }) => {
  const user = await tinfra.api.createUser({ name: 'Ada' });
  expect(user.name).toBe('Ada');
});
```

A future browser fixture might support `const page = await tinfra.frontend.page()` and standard Playwright locators, but its API and lifecycle are not designed or implemented here. Vitest globals can remove Vitest imports only when the user explicitly enables them; the plugin should not enable them implicitly.

### 5.2 Runtime and types are separate

Vitest supports Vite plugins, setup files and per-test hooks. The candidate design has the plugin configure a setup file that attaches an actual per-test Tinfra session to the test context and registers cleanup. A project-specific declaration augments Vitest's `TestContext` with the corresponding types. Declaration merging alone does not create runtime properties; a Vite transform alone does not make VS Code or plain `tsc` understand them.

Sessions must not rely on a mutable global current-test variable. Verify concurrent tests, worker isolation, cancellation, skip, failed setup and teardown, partial acquisition, watch reruns and scope behavior against the pinned Vitest version. `setupFiles` runs before each test file; `globalSetup` is in a separate global scope and can share serializable metadata, not live clients, with workers. Eager setup may acquire resources for tests that do not use them; lazy acquisition and resource selection are design work, not assumed guarantees. Unknown dependencies must be handled conservatively.

Ambient augmentation applies to a TypeScript program, not automatically to just one runtime project. Multiple Vitest projects with incompatible Tinfra configurations, missing plugin setup, separate tsconfigs and stale declarations need an explicit solution; do not advertise types for resources unavailable at runtime. Cleanup must be verified for the pinned Vitest version, including skipped tests, rather than relying on one hook without evidence.

### 5.3 Alternatives

- Vitest `test.extend` is an official fixture mechanism with lifecycle and type inference, but returns an extended test API that normally requires an import. It is a useful implementation option only if the resulting user experience is agreed.
- Rewriting test imports through Vite transforms is possible in principle but introduces source-map, scope, cache and tooling differences; it cannot by itself solve editor types. Do not use it as an unverified shortcut.
- Global resource names reduce typing but introduce collisions and cross-project ambiguity. Prefer the explicit `tinfra` context namespace.
- A TS language-service plugin can enhance an editor but does not replace declarations for `tsc` and CI. Do not depend on editor-only inference.

## 6. Contract sources and discovery

### 6.1 APIs

Prefer an explicit local source in `tinfra.config.ts`:

```typescript
api: http.service({
  id: 'api',
  url: 'http://localhost:8080',
  contract: http.openapi('./backend/openapi.yaml'),
}),
```

Interpret OpenAPI only within the actually supported version, schema keywords and serialization capabilities. Reject unsupported features with source locations and actionable diagnostics; do not silently drop them. The document is a declared contract, not proof that a deployed server conforms. HTTP execution must validate actual wire responses where promised.

A future discovery command may scan explicitly authorized local roots for candidate JSON/YAML files, show candidates and require selection when ambiguous. Persist the selected authority in configuration rather than silently choosing on every run. Respect canonical paths, symlink resolution and approved local reference roots.

Some frameworks optionally publish OpenAPI over HTTP. Remote discovery would be a separate explicit capability and authorization decision, not an implicit network request during config loading, planning or generation. Enforce destination, redirect, size, timeout and credential policies; capture or pin the result with provenance before deterministic generation. Fetching one remote document must not implicitly enable remote `$ref` resolution. Remote references remain disabled under the current approved scope.

Go or Express routes alone do not specify response schemas, request bodies or business behavior. If no authoritative contract is available, expose raw HTTP or allow manual Standard Schema declarations; do not manufacture types from observed routes or responses. Capture identity, source location, fingerprint and version separately from endpoint URLs and resource identities. Report conflicting authorities rather than silently merging them.

### 6.2 Web applications

A declared route inventory may provide route names and parameters:

```typescript
frontend: web.site({
  id: 'frontend',
  url: 'http://localhost:3000',
  routes: { login: '/login', user: '/users/:id' },
}),
```

Future framework adapters may consume supported route metadata, for example Next.js typed routes or React Router type generation, subject to explicit framework/version support. Executing a route configuration is trusted code execution, not passive discovery. Dynamic patterns, authorization, redirects and runtime differences must not be presented as complete static knowledge.

A typed route is not a UI behavior contract. It cannot prove the existence or meaning of buttons, forms, accessible labels, state or business effects. Runtime browser assertions should inspect the actual page; observed controls may be suggestions or evidence, never silently accepted as authoritative specifications. Playwright's user-facing locators are an example of a suitable interaction seam.

## 7. Generation, editor behavior and CI

Static TypeScript cannot infer the content of an arbitrary YAML file solely from a runtime path string. A typed OpenAPI experience therefore requires declarations or artifacts prepared before editor/type-check use, or a separately designed editor integration plus a portable CI solution. A runtime-only import can avoid preparation but cannot promise equivalent compile-time operation inference.

The desired workflow is automatic preparation on project setup or development/test startup, with incremental regeneration and watch support. Keep generated partitioning and internal paths out of ordinary tests; stable public service/group entries must not create one massive all-services barrel. Do not claim a first-clone VS Code experience until initialization and tsconfig inclusion are demonstrated.

Generated artifacts remain committed by default under the approved direction. Generation must be deterministic and owned by a manifest; protect handwritten files, traversal and symlinks. `generate --check` is non-mutating and fails on drift. A cache-only or ignored-artifact policy is a separate maintainer decision. Candidate generated API baselines require explicit review; never automatically accept them.

Manual Standard Schema execution and raw HTTP do not require compiler or generation dependencies. Generated clients may require their explicitly declared runtime dependencies; current generated HTTP clients require `tinfra/http` and the compiler-documented Ajv version. Preserve valid Node ESM distribution despite extensionless handwritten TypeScript imports.

## 8. Suggested first prototype and acceptance criteria

Prototype only after maintainer approval. Start with one existing HTTP API, one local OpenAPI 3.1 document and Vitest; no database, browser or infrastructure provisioning.

1. A user configures the plugin once and writes a test importing only `test` and `expect` from Vitest. `({ tinfra })` resolves the configured API in runtime.
2. A clean clone with the documented preparation path gives VS Code and `tsc` accurate operation, parameter and response types; invalid operation names and required parameter omissions fail type checking.
3. A real mock HTTP server demonstrates successful data, declared HTTP error, invalid response, explicit negative request and cancellation. The same shared executor remains available to manual and generated clients.
4. Contract changes update generated artifacts deterministically; `generate --check` reports drift without writes. Missing, ambiguous, unsupported and unauthorized sources fail visibly.
5. Concurrent tests use isolated or explicitly shared sessions; failure, cancellation, skip and partial setup are covered by cleanup tests. No network or infrastructure access occurs merely by loading config or checking drift.
6. Run targeted architecture, formatting, lint, type, unit, integration and clean Node/Bun distribution checks. Report exact commands and results; do not modify approved API baselines without maintainer approval.
7. Measure preparation and test-start overhead on representative fixtures. These are acceptance measurements to collect, not current benchmark claims.

After the HTTP/Vitest prototype is reviewed, separately evaluate route metadata, browser fixtures and managed resources against real requirements. Do not add speculative packages or abstractions to prove future extensibility.

## 9. Maintainer decisions

- Approve or revise the proposed breaking HTTP interface, names, operation collision policy and flat-versus-structured invocation rules.
- Decide status-aware behavior for undeclared statuses and invalid payloads: typed errors versus explicit non-declared result variants.
- Approve the Vitest plugin and per-test namespace approach after verifying context injection, lifecycle and multi-project TypeScript behavior.
- Define initialization and watcher UX, generated entry points, artifact ownership and first-clone editor behavior without weakening the committed-by-default policy.
- Define precedence, explicit approval and security controls for automatic discovery; remote discovery and remote references require separate decisions.
- Decide supported web route metadata sources and how browser lifecycle integrates with existing runners.
- Decide extension and interceptor semantics, including validation ordering, failure handling, credential redaction and cancellation.
- Decide how resource selection, ownership, isolation and borrowed environments interact with test scopes and concurrency.

## 10. References

- [Tinfra specification](../specification/TINFRA-SPECIFICATION.md), especially project declarations, resource ownership and progressive adoption.
- [ADR 0005: extensible compiler composition](../decisions/0005-extensible-compiler.md).
- [Vitest test context and fixtures](https://vitest.dev/guide/test-context), [hooks](https://vitest.dev/api/hooks), [setup files](https://vitest.dev/config/setupfiles), [global setup](https://vitest.dev/config/globalsetup), [plugin API](https://vitest.dev/api/advanced/plugin), and [globals](https://vitest.dev/config/globals).
- [TypeScript declaration merging](https://www.typescriptlang.org/docs/handbook/declaration-merging.html#module-augmentation) and [editor plugins](https://www.typescriptlang.org/tsconfig/plugins.html).
- [OpenAPI 3.1.1 specification](https://spec.openapis.org/oas/v3.1.1.html), [FastAPI OpenAPI configuration](https://fastapi.tiangolo.com/tutorial/metadata/), and [springdoc](https://springdoc.org/getting-started.html).
- [Next.js typed routes](https://nextjs.org/docs/app/api-reference/config/typescript), [React Router type generation](https://reactrouter.com/explanation/type-safety), and [Playwright locators](https://playwright.dev/docs/locators).
