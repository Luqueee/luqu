# 0006 — HTTP methods, path and query parameters in discovered clients

Status: accepted by the maintainer.

## Problem

The portable HTTP contract already carries every HTTP method and path, query and header parameters, and the OpenAPI importer reads them. Discovery and project clients do not: `manifestOperation` accepts only `POST` with literal paths and header parameters, the project manifest types `method` as the literal `POST`, Express selects one literal `POST` route, and the Fiber analyzer selects `POST` routes. Every discovered contract, and every OpenAPI document emitted from it, is therefore a set of body-carrying `POST` calls.

## Decision

Support `GET`, `POST`, `PUT`, `PATCH` and `DELETE` with path parameters, query parameters and the existing header parameters in discovered project clients, without changing the portable contract model.

1. **Contract.** `PortableHttpOperation` is unchanged. Paths use `{name}` placeholders, as the OpenAPI importer does. Project-client validation requires every placeholder to match exactly one required `in: 'path'` parameter and the reverse; path parameter schemas are scalar (string, integer, number, boolean). Query parameters are scalars or arrays of scalars (`style: 'form'`, `explode: true`). `GET` and `DELETE` operations carry no request body. Duplicate `(name, in)` pairs, cookies, matrix/label/deepObject styles and form or multipart bodies are rejected with the operation id in the message.
2. **Manifest.** Stays `version: 1`, additive and still strictly decoded: `method` becomes the five-method union; operations gain optional `path` parameters (`params`) and `query` entries beside `headers` and `body`. Manifest and CLI ship together, nothing is published, and an older decoder fails loudly on the new fields.
3. **Generated declarations.** The call input becomes `{ path?; query?; headers?; body? }`, required exactly when any member of that location is required, and matches the input shape the HTTP adapter already supports. Existing body/header-only operations keep their current declaration.
4. **Runtime.** The client binder passes path, query and header specs to the HTTP adapter's contract and validates them with the same JSON Schema validators as bodies. Path values are percent-encoded by the adapter's `interpolatePath`; the binder never concatenates URLs.
5. **Discovery.** Adapters map framework route syntax to `{name}` (`:id` in Express and Fiber). Source selection gains an optional `method` (default `POST`, so existing configurations are unchanged) and the selected `path` is the route pattern as written in source. Evidence rules stay the ones in force: no schema is inferred without proof in the source; unresolved parameters or methods fail with a diagnostic instead of becoming permissive schemas. Express ships first, Fiber follows once the runtime support above has landed.
6. **OpenAPI emitter.** Already maps methods and parameters; this change adds round-trip tests for the new shapes and keeps `{name}` paths.
7. **Caching.** No identity bump is needed: the CLI cache key already includes a digest of the `@tinfra/codegen` code, so a generator change invalidates cached discovery results by itself.

## Non-goals

Cookies, request bodies on `GET`/`DELETE`, content types other than JSON, wildcard and regex routes, route middleware that changes the wire contract, and optional-path-parameter conventions.

## Consequences

Public API additions need review: the optional `method` in the Express (and later Fiber) source configuration and the new optional manifest fields. A discovered contract can now describe ordinary REST resources, so the emitted OpenAPI stops being limited to `POST` calls.
