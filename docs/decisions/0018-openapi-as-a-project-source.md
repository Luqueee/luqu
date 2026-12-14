# 0018 — OpenAPI as a project source

Status: proposed; accepted when the maintainer approves the PR that introduces it. Builds on ADR 0003, 0005 and 0007. Implemented on `feat/openapi-source` (source kind, merging, shared schema types).

## Context

A real use of Tinfra (a sandbox for Kena, a multi-service Discord platform) had a service, `api-db`, whose contract already exists as OpenAPI 3.1 documents shared by its Go server and TypeScript clients: one file per domain, `$ref`s between files, `security`, response headers and `x-*` extensions.

`tinfra generate` cannot use them. `importOpenApi` and `generateServiceContract` are public functions, but no `source` kind calls them, so the project had to script the pipeline itself (`scripts/generate-contracts.ts`) and was forced to work around three limits of the library:

- **Strict subset.** `security`, response `headers` and `x-*` fields were rejected. ADR 0003 says an unsupported feature is rejected rather than silently ignored, and that stays the default. The sandbox needed an explicit opt-in. This was added as `ignore: ['security', 'headers', 'extensions']`, together with `format` as an annotation, `$ref` with sibling keywords as `allOf`, and explicit `limits` for the fixed 20 operations / 128 schemas slice.
- **One contract per binding.** `api-db` is split in domains (`bots`, `globalconfig`, `botsguilds`, `greeterbirthdays`, …). A binding takes one contract, so the script merges the imported contracts by hand, keeping schema ids (they carry the document path, so they do not collide).
- **Size.** The generated client held one TypeScript `namespace` per operation with its own copy of every schema it reaches, and an indented JSON manifest with every description. With four domains (33 operations) the file was 698 KB; one domain was 138 KB.

The result worked: a test created a bot, a guild config and a birthday through the typed client, and the compiler caught a wrong status (`200`, not `201`). It is worth making that path a first-class one.

## Decision

### A `source` kind for OpenAPI documents

```ts
tinfra.bind('apiDb', service(...), {
  source: {
    kind: 'openapi',
    files: ['../contracts/http/api-db/bots/openapi.yaml', '../contracts/http/api-db/globalconfig/openapi.yaml'],
    roots: ['../contracts/http'],
    ignore: ['security', 'headers', 'extensions'],
    limits: { schemas: 512 },
  },
});
```

`tinfra generate` writes `.tinfra/apiDb/contract.ts` and `generate --check` compares it, like the discovery sources. The importer is the existing one; no new parsing.

### Several documents make one contract

`files` lists the documents of one binding. Their operations are concatenated and their schemas joined by id. Two operations with the same `operationId` fail with the two files named. Merging is a pure function over `PortableHttpContract` (`mergeContracts`), also exported.

### Authentication stays explicit

`ignore: ['security']` drops the scheme and the client does not apply it. A later change may read `securitySchemes` and suggest `credentials` for the binding; it is out of this ADR because a scheme does not say where the secret comes from.

### Generated size

Implemented without changing the manifest's validation or the wire behavior:

- The schemas of a service are emitted once, in a shared `Schemas` interface; each operation declares only its inputs and responses as members that point at it (`Schemas["schema12"]`).
- The runtime manifest drops the keywords that only describe (`description`, `title`, `examples`, `deprecated`), keeping validation keywords and property names that look like them, and writes one definition or operation per line. The types keep the documentation for the editor.

For the four `api-db` domains (33 operations) the file went from 698 KB to 273 KB, 107 KB of which are types and 132 KB the manifest. The project contract path has no size limit of its own; the 128 KiB limit belongs to the per-operation client generator.

## Out of scope

OpenAPI 3.0 (still rejected), non-JSON bodies, cookie parameters, remote references, and discriminators (kept as schema keywords only if the codec accepts them; to be checked against the Kena documents).

## Risks

- The 273 KB file is still large for review. A further step would share the manifest definitions with the types (one source of truth) or split a service by document; neither is needed to use the source.
- `ignore` makes a document import that does not describe everything the service does. The option is per source and named, so a review of `tinfra.config.ts` shows what was set aside.
- The shared `Schemas` interface changes the shape of generated files: contracts committed by projects change on the next `generate`, though not what they accept or return.
- Merging documents hides name clashes between domains unless schema ids stay document-qualified, as today.

## Alternatives considered

- **Keep the script in the user's repo.** It works, but each project re-implements merging and the limits, and cannot use `generate --check`.
- **One binding per document.** It avoids merging, but then one service has several `url` outputs and a test needs several clients for the same server.
- **Raise the limits globally.** The slice limits bound compilation; making them explicit per source keeps the safe default.
