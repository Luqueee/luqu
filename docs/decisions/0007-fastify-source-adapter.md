# 0007 — Fastify source adapter

Status: accepted by the maintainer.

## Decision

Fastify support is a module of `@tinfra/discovery-ts` (`frameworks/fastify`), next to Express, sharing a source-project loader (`project/`) that confines path resolution to the source root. The adapter is a `SourceAdapter` with `kind: 'fastify'`.

1. **Evidence is the declared route schema.** A Fastify route carries its contract as JSON Schema (`schema.params`, `querystring`, `headers`, `body`, `response` by status). The adapter reads those literals; it never analyses handlers. Schemas must evaluate to plain JSON from literals and top-level `const`s (same file or relative imports); spreads, computed keys, calls, `$ref` outside local `#/` references, `nullable` and unknown `schema` keys fail with a diagnostic.
2. **Selection.** `operations: [{ id, path, method? }]` (default `POST`, as in ADR 0006); an array like Fiber so one service can expose several routes. `path` is the pattern as registered, with `:name` parameters; the contract path uses `{name}`.
3. **Registration forms.** Shorthand methods and `route()` with one literal method on the instance created at the entry's top level by `fastify()` (imported, or from `require('fastify')`, also called directly as `require('fastify')()`); route options may be a literal or a top-level `const` object literal; local or relatively imported plugins registered with an optional literal `prefix`. Hooks, `addSchema`, third-party plugins, instance options that change routing or serialisation (`ajv`, `routerOptions`, `caseSensitive`, ...) and route options other than `schema`/`handler` are rejected.
4. **Mapping.** Path parameters come from `:name` (schema from `schema.params`, scalar, default string); `querystring` properties become query parameters (scalar or array of scalar); `headers` properties become string header parameters; a body is allowed only for POST/PUT/PATCH; at least one 2xx response schema is required.

## Consequences

The Express and Fastify adapters now repeat contract-assembly, selection validation, route-pattern handling and cache fingerprinting; extracting a shared core is the next change. Third-party plugins and shared schemas (`addSchema`) are out of scope until a concrete need appears.
