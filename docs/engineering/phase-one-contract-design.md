# Proposed Phase 1 HTTP contract design

**Status: proposal, not approved or implemented.** The [behavior specifications](../../openspec/specs/), [product and engineering baseline](../specification/TINFRA-SPECIFICATION.md), especially §§3–6, 12, 21 and 23, and accepted [foundation](../decisions/0001-engineering-foundation.md) and [Phase 0](../decisions/0002-phase-zero-plan.md) decisions govern. This document proposes a concrete Phase 1 design and decisions for review; it does not close the Phase 0 gate, authorize new packages or change the specification. All APIs below except the explicitly identified current raw/manual example are illustrative future APIs, not promises of current exports.

## Boundary and contract models

Phase 1 is HTTP-only, unary request/response, static OpenAPI 3.1 import and deterministic client generation. Manual execution is independent of import, compilation and generation. Contracts identify logical operations independently of target URLs, instances and credentials. Types below are design sketches, not complete compilable package declarations. Every collection is readonly; JSON means JSON-compatible values only, excluding functions, `undefined` and cycles. Branded identifiers are created only after validation.

```ts
import type { StandardSchemaV1 } from '@standard-schema/spec';

type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
type ContractId = string & { readonly __contractId: unique symbol };
type OperationId = string & { readonly __operationId: unique symbol };
type SchemaId = string & { readonly __schemaId: unique symbol };
type LocalBindingId = string & { readonly __localBindingId: unique symbol };

type SourceLocation = {
  readonly uri: string;
  readonly pointer: string;
  readonly line?: number;
  readonly column?: number;
};
type Provenance = {
  readonly source: 'manual' | 'openapi' | 'enrichment';
  readonly dialect?: string;
  readonly digest?: string; // sha256 of original source bytes
  readonly location: SourceLocation;
};
type Diagnostic = {
  readonly code: string;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly location: SourceLocation;
  readonly related?: readonly SourceLocation[];
  readonly remediation?: string;
};
type Capability =
  | 'validate-request'
  | 'validate-response'
  | 'encode-request'
  | 'decode-response'
  | 'portable-schema'
  | 'generate-types'
  | 'raw-exchange';
type SemanticIdentity = {
  readonly id: string; // e.g. users.UserId, not a process-local address
  readonly schema: SchemaId;
  readonly provenance: Provenance;
};
type SchemaRef = { readonly kind: 'ref'; readonly id: SchemaId };
type PortableSchema = {
  readonly id: SchemaId;
  readonly dialect: 'https://json-schema.org/draft/2020-12/schema';
  readonly schema: Json; // validated supported JSON Schema; $ref targets retained, not inlined
  readonly provenance: Provenance;
};
type HttpParameter = {
  readonly name: string;
  readonly in: 'path' | 'query' | 'header';
  readonly required: boolean;
  readonly style: 'simple' | 'form';
  readonly explode: boolean;
  readonly schema: SchemaRef;
  readonly provenance: Provenance;
};
type Media = { readonly mediaType: 'application/json'; readonly schema: SchemaRef };
type ResponseCase = {
  readonly status: number;
  readonly outcome: 'success' | 'error';
  readonly body?: Media; // absent means no declared body
  readonly headers: readonly HttpParameter[];
  readonly provenance: Provenance;
};
type HttpOperation = {
  readonly id: OperationId;
  readonly name: string;
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly path: string; // OpenAPI {name} templates
  readonly parameters: readonly HttpParameter[];
  readonly requestBody?: { readonly required: boolean; readonly content: Media };
  readonly responses: readonly ResponseCase[];
  readonly security: readonly SecurityAlternative[]; // OR; each alternative is AND
  readonly capabilities: readonly Capability[];
  readonly provenance: Provenance;
};
type SecurityAlternative = { readonly schemes: readonly SecurityScheme[] };
type SecurityScheme =
  | { readonly kind: 'bearer'; readonly id: string }
  | {
      readonly kind: 'api-key';
      readonly id: string;
      readonly in: 'header' | 'query';
      readonly name: string;
    };
type PortableHttpContract = {
  readonly version: 1;
  readonly protocol: 'http';
  readonly interaction: 'request-response';
  readonly id: ContractId;
  readonly sources: readonly Provenance[];
  readonly schemas: readonly PortableSchema[];
  readonly operations: readonly HttpOperation[];
  readonly identities: readonly SemanticIdentity[];
  readonly requiredCapabilities: readonly Capability[];
};
```

The schema table is a graph, indexed by stable IDs derived from the source identity and JSON Pointer; recursive references stay edges. Import resolves pointers and verifies targets without recursively expanding the graph. Original source pointers remain available for diagnostics. IDs and portable paths are project-relative and canonicalized; no absolute machine paths, credentials, timestamps or target addresses enter artifacts. Schema references are not arbitrary URLs, and unresolved, ambiguous or non-schema references fail. The IR preserves the schema constraints and composition supported by the matrix below, as well as missing versus present and null separately. A wire JSON schema does not describe an arbitrary in-memory transformation.

Representative serialized IR (illustrative identifiers are shown as their wire strings):

```json
{
  "version": 1,
  "protocol": "http",
  "interaction": "request-response",
  "id": "users.v1",
  "sources": [
    {
      "source": "openapi",
      "dialect": "3.1.1",
      "digest": "sha256:0000000000000000000000000000000000000000000000000000000000000000",
      "location": { "uri": "api/users.yaml", "pointer": "" }
    }
  ],
  "schemas": [
    {
      "id": "users.UserId",
      "dialect": "https://json-schema.org/draft/2020-12/schema",
      "schema": { "type": "string" },
      "provenance": {
        "source": "openapi",
        "location": { "uri": "api/users.yaml", "pointer": "/components/schemas/UserId" }
      }
    },
    {
      "id": "users.User",
      "dialect": "https://json-schema.org/draft/2020-12/schema",
      "schema": {
        "$ref": "#/$defs/User",
        "$defs": {
          "User": {
            "type": "object",
            "properties": { "name": { "type": "string" }, "manager": { "$ref": "#/$defs/User" } },
            "required": ["name"]
          }
        }
      },
      "provenance": {
        "source": "openapi",
        "location": { "uri": "api/users.yaml", "pointer": "/components/schemas/User" }
      }
    }
  ],
  "operations": [
    {
      "id": "users.getUser",
      "name": "getUser",
      "method": "GET",
      "path": "/users/{id}",
      "parameters": [
        {
          "name": "id",
          "in": "path",
          "required": true,
          "style": "simple",
          "explode": false,
          "schema": { "kind": "ref", "id": "users.UserId" },
          "provenance": {
            "source": "openapi",
            "location": {
              "uri": "api/users.yaml",
              "pointer": "/paths/~1users~1{id}/get/parameters/0"
            }
          }
        }
      ],
      "responses": [
        {
          "status": 200,
          "outcome": "success",
          "body": {
            "mediaType": "application/json",
            "schema": { "kind": "ref", "id": "users.User" }
          },
          "headers": [],
          "provenance": {
            "source": "openapi",
            "location": {
              "uri": "api/users.yaml",
              "pointer": "/paths/~1users~1{id}/get/responses/200"
            }
          }
        }
      ],
      "security": [],
      "capabilities": ["validate-response", "raw-exchange"],
      "provenance": {
        "source": "openapi",
        "location": { "uri": "api/users.yaml", "pointer": "/paths/~1users~1{id}/get" }
      }
    }
  ],
  "identities": [],
  "requiredCapabilities": ["validate-response"]
}
```

The all-zero digest is illustrative, not the hash of an actual source. A real artifact must contain the actual source digest and every referenced schema.

An executable manual contract keeps behavior in memory rather than pretending functions serialize:

```ts
type ExecutableSchema<Encoded, Decoded> = {
  // Standard Schema validates unknown input and returns Decoded; it needs no introspection.
  readonly validator: StandardSchemaV1<Encoded, Decoded>;
  // Explicit when Decoded must be serialized back to Encoded; not inferred from validation.
  readonly encode?: (value: Decoded) => Encoded | Promise<Encoded>;
  readonly jsonSchema?: { readonly input: Json; readonly output: Json }; // optional, losslessly representable only
  readonly localBinding?: LocalBindingId;
};
type ManualHttpOperation<WireInput, Input, WireOutput, Output> = {
  readonly id: OperationId;
  readonly method: HttpOperation['method'];
  readonly path: string;
  readonly input: ExecutableSchema<WireInput, Input>;
  readonly output: ExecutableSchema<WireOutput, Output>;
  readonly provenance: Provenance;
  readonly capabilities: readonly Capability[];
};
type ExecutableManualContract<Operations> = {
  readonly id: ContractId;
  readonly operations: Operations;
  readonly provenance: Provenance;
};
```

Direction is explicit: a Standard Schema accepts its declared input and produces its output. For requests the public input and the actual encoded transport value must be chosen by the operation's declared codec; for responses the wire input is validated/decoded into the public output. Do not assume Standard Schema validation reverses a transform. Missing encode capability makes transformed request generation or execution unavailable with a diagnostic, not an unsafe cast. Async validation is supported. Input and output JSON Schema conversion via [Standard JSON Schema](https://standardschema.dev/json-schema) is optional and capability-checked; it is not introspection, proof of lossless conversion, or a requirement for validation via [Standard Schema](https://standardschema.dev/). Local refinements, codecs and callbacks remain in a local registry keyed by binding ID with explicit ownership and lifetime. Portable export fails with location and missing capability if their behavior cannot be represented faithfully; no silent dropping or partial contract. Consumers may execute a manual schema without ever exporting it. Enrichments are separately sourced reviewed declarations; a conflict with the base fails with both provenances unless a named, explicitly authorized override is supported. Observations never become authority automatically.

## Final Phase 1 OpenAPI 3.1 support matrix (proposed)

This is the **full acceptance target**, not the much smaller prototype described below. Import is closed-world: validate the entire selected document and reachable schema graph before emitting; unsupported constructs never silently become weaker contracts. A selector may restrict operations, but the result records the selector and selected/excluded operation IDs and emits a coverage diagnostic; excluded operations are not claimed covered. Unknown constructs in a selected operation or its reachable components are errors. Document-level semantics affecting selection or security are always checked. `validate` without a selector checks every operation. The importer accepts OpenAPI **3.1.x** only, interpreted against [OAS 3.1.1](https://spec.openapis.org/oas/v3.1.1.html) and its JSON Schema dialect; reject 3.0, other dialects and unsupported vocabulary with actionable locations.

| Area               | Supported final subset                                                                                                                                                                                                                                                                                                                                                                                    | Explicit rejection / diagnostic                                                                                                                                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Input              | Local JSON or YAML files; safe YAML parsing and duplicate-key rejection; document size/depth limits                                                                                                                                                                                                                                                                                                       | Invalid, ambiguous or duplicate keys; executable/custom YAML tags; unsupported version/dialect; remote refs, including remote schema IDs, disabled, no network fetch                                                                                                                                                 |
| Operations         | GET, POST, PUT, PATCH, DELETE; literal paths and required `{name}` path parameters; unique operationId or explicit stable mapping                                                                                                                                                                                                                                                                         | Other methods, duplicate IDs, unmatched path templates, ambiguous route or generated name; no guessed remapping                                                                                                                                                                                                      |
| Path               | `simple`, explode false; scalar string, integer, number, boolean; percent-encode values as path segments                                                                                                                                                                                                                                                                                                  | Arrays, objects, other styles/explode, `allowReserved` or optional path params                                                                                                                                                                                                                                       |
| Query              | `form`, explode true for scalars and arrays of scalars; explode false for scalars and comma-delimited arrays; encode names and values per URI rules                                                                                                                                                                                                                                                       | Objects, nested arrays, deepObject, spaceDelimited, pipeDelimited, allowReserved, unsupported styles                                                                                                                                                                                                                 |
| Request headers    | `simple`, explode false, scalar string/number/integer/boolean; case-insensitive header names; safe string encoding                                                                                                                                                                                                                                                                                        | Arrays/objects, CR/LF, duplicate case-insensitive names, conflicting reserved transport/auth headers                                                                                                                                                                                                                 |
| Request body       | One `application/json` representation, required or optional; preserve absent vs explicit JSON null                                                                                                                                                                                                                                                                                                        | Other or multiple media types, multipart, form, binary, streaming; body serialization unsupported by schema/codec                                                                                                                                                                                                    |
| Responses          | Explicit numeric status codes; 2xx success and other explicitly declared codes declared errors; JSON body or no body; scalar `simple` response headers with declared requiredness                                                                                                                                                                                                                         | `default`, status ranges, unsupported media or headers, duplicate/conflicting cases; unexpected status/media and invalid/missing body or required header are observable validation failures                                                                                                                          |
| Security           | HTTP Bearer and API key in header or query; OpenAPI alternatives are OR, schemes within an alternative AND; inherit root security, operation override and empty array mean no auth; caller supplies credentials at binding time                                                                                                                                                                           | Other schemes, cookie keys, unsupported OAuth scopes; missing credential, conflicting parameter/header/query names; never store or print secrets                                                                                                                                                                     |
| References         | Local JSON Pointer references, including recursive schemas; JSON Pointer escaping; preserve identity and provenance; resolve legal reference siblings according to the selected dialect                                                                                                                                                                                                                   | Remote/external references, unresolved pointers, illegal reference targets, unsupported sibling semantics, or a schema dialect/base change; cycle-safe traversal and diagnostics                                                                                                                                     |
| Schema assertions  | `type` including supported unions and `null`, `enum`, `const`, `properties`, `required`, boolean/schema `additionalProperties`, `items`, `prefixItems`, `minItems`, `maxItems`, `uniqueItems`, `minProperties`, `maxProperties`, `minLength`, `maxLength`, `pattern`, `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`, `allOf`, `anyOf`, `oneOf`, `not`, local `$ref`, `$defs` | Unsupported assertion, applicator or vocabulary fails closed, including `unevaluatedProperties`, `unevaluatedItems`, `contains`, `minContains`, `maxContains`, `dependentSchemas`, `dependentRequired`, `patternProperties`, `propertyNames`, `if`/`then`/`else`, dynamic/recursive references and content encodings |
| Schema annotations | `title`, `description`, `default`, `examples`, `deprecated`, `readOnly`, `writeOnly` retained as annotations; unknown non-semantic extensions retained with provenance only if explicitly classified                                                                                                                                                                                                      | `format` unless a declared, tested format policy is selected; do not silently treat an assertion as annotation. Reject unsupported semantic extensions and constraints; `readOnly`/`writeOnly` are not authorization or automatic data removal                                                                       |

JSON Schema `additionalProperties` defaults according to the dialect; do not silently make objects closed. Resolve `allOf`/`oneOf` according to validation semantics, not by naive object merging. For nullable fields, absence and JSON `null` are distinct. Implement limits for local file bytes, nesting, reference graph size and regex handling; fail with a diagnostic rather than weaken validation. Effective security and parameter inheritance/overrides must be normalized according to OAS before conflict checks. No automatically generated destructive test is authorized by the presence of POST/PUT/PATCH/DELETE.

## Consumption examples

The existing Phase 0 surface below is real: `get` returns a raw `Response`; a manual GET validates path params and response with Standard Schema. It is not the proposed richer response API. Use a Standard Schema provider such as Zod only if installed by the consumer.

```ts
import { http } from 'tinfra/http';
import { z } from 'zod';

const raw = http.client({ baseUrl: 'http://localhost:8080' });
const health = await raw.get('/health');
if (!health.ok) throw new Error(`health: ${health.status}`);

const usersContract = http.define({
  getUser: {
    method: 'GET',
    path: '/users/:id',
    params: z.object({ id: z.string() }),
    response: z.object({ id: z.string(), name: z.string() }),
  },
});
const users = http.client({ baseUrl: 'http://localhost:8080', contract: usersContract });
const user = await users.call('getUser', { id: '123' });
```

The rest of this section uses **proposed illustrative APIs**, including package paths, result discriminants, enrichment and service binding. They do not exist merely because they appear here. `openapi` means static local import during compilation, not a runtime network fetch. An enrichment adds reviewed semantic identities without modifying the Go service's authoritative file; it does not infer a business relationship.

```ts
import { defineProject } from 'tinfra'; // proposed
import { http, defineSemanticIdentity } from 'tinfra/http'; // proposed additions
import { usersContract } from './users.manual';
import { createUsersClient } from './generated/users/client';
import { createBillingClient } from './generated/billing/client';
import { VendorClient } from 'vendor-sdk';

const userId = defineSemanticIdentity({
  id: 'users.UserId',
  schema: '#/components/schemas/UserId',
});
const usersSource = http.openapi({ file: './api/users.openapi.yaml', enrichments: [userId] });
const billingSource = http.openapi({ file: './api/billing.openapi.json' });
const usersUrl = 'http://127.0.0.1:8080';
const billingUrl = 'http://127.0.0.1:8081';
const token = process.env.USERS_TOKEN;
const billingKey = process.env.BILLING_KEY;
if (!token || !billingKey) throw new Error('Provide test credentials');
const project = defineProject({
  users: http.service({ id: 'users', contract: usersSource }),
  billing: http.service({ id: 'billing', contract: billingSource }),
});
// Binding targets and credentials are runtime inputs, never generated artifacts.
const manual = http.client({ baseUrl: usersUrl, contract: usersContract });
const imported = http.client({ baseUrl: usersUrl, contract: project.services.users.contract });
const generated = createUsersClient({ baseUrl: usersUrl, bearerToken: token });
const billing = createBillingClient({ baseUrl: billingUrl, apiKey: billingKey });
const existing = http.attachClient({ client: new VendorClient(usersUrl), ownership: 'borrowed' });
// No operation validation or automatic coverage is claimed for opaque `existing`.

const a = await manual.call('getUser', { id: '123' });
const b = await imported.call('getUser', { id: '123' });
const c = await generated.getUser({ path: { id: '123' } });
if (c.kind === 'success') console.log(c.data.name); // declared 200, validated body
const missing = await generated.getUser({ path: { id: 'missing' } });
if (missing.kind === 'declared-error') console.log(missing.status, missing.error); // e.g. 404
const exchange = await generated.raw.getUser({ path: { id: '123' } });
if (exchange.kind === 'invalid-response')
  console.log(exchange.status, exchange.issues, exchange.body);
// Explicit negative path bypasses request validation, not response observation.
const invalid = await generated.raw.getUser({ path: { id: '' } }, { validateRequest: false });
console.log(invalid.status, invalid.headers, invalid.body);
```

Convenience calls return a discriminated success/declared-error result, and expose unexpected status/media and malformed response as distinguishable failures with the raw exchange; transport and cancellation remain typed failures. Raw mode retains status, headers, raw body and validation issues; an intentional invalid request must explicitly opt out of request validation per call. This is not permission to mutate a remote target. Response validation remains on unless explicitly requested as an observation-only mode, which must report its limitations. The exact raw body representation, memory limits, credential provider and API signatures require review. The sketch's raw result must include `status`, `headers` and `body` on every received-response variant, including invalid responses. `a`, `b`, and `c` demonstrate intended equivalent operations only after manual and imported contracts are actually aligned. The proposed named generated method is an additional interface; preserving `client.call('getUser', input)` across all three modes avoids rewriting existing tests.

## Generated clients and output ownership

Two alternatives:

1. **Typed operation facade over the common HTTP executor:** per-service operation modules expose named methods and refer to generated portable contract/schema artifacts. Runtime validation and serialization use the shared HTTP adapter. Advantages: same behavior for manual/imported/generated paths, small generated code, common error/negative handling. Cost: runtime dependency and validator loading must be measured and explicit.
2. **Standalone per-operation generated fetch functions:** each module embeds serialization/validation code and returns typed results. Advantages: potential tree shaking and fewer runtime indirections. Costs: repeated logic, larger code, harder parity and security fixes, generator/validator coupling. Type-only generation is not runtime validation.

Propose option 1, subject to measured bundle and clean-consumer evidence, not adoption by this document. Keep schemas and operations modular, e.g. `generated/users/operations/get-user.ts`, `schemas/user.ts`, `client.ts`, `index.ts` and a manifest; split by cohesive service and operation, never emit a giant all-services file. Cyclic schema references use lazy graph lookup rather than recursive expansion. Generate named public exports only; stable names are based on explicit operationId or reviewed mapping. Case normalization and filesystem case-folding collisions, duplicate IDs, reserved identifiers and cross-service export conflicts fail with both source locations and remediation; never silently suffix or rename a public API. Separate service namespaces avoid collisions where possible.

```ts
type GeneratedManifest = {
  readonly version: 1;
  readonly generator: {
    readonly name: string;
    readonly version: string;
    readonly plugins: readonly { readonly name: string; readonly version: string }[];
  };
  readonly contractVersion: 1;
  readonly sources: readonly {
    readonly projectRelativePath: string;
    readonly sha256: string;
    readonly selector?: string;
  }[];
  readonly options: Json; // normalized, secret-free
  readonly files: readonly {
    readonly path: string;
    readonly sha256: string;
    readonly operationIds: readonly string[];
  }[];
};
```

The manifest is generator-owned; paths are relative to one declared output root. Validate canonical normalized paths, reject absolute paths, `..`, platform-reserved names and symlinks in existing output root/components or targets, and prevent escape even during writes; use safe directory-relative no-follow operations where available, fail closed where race-safe guarantees cannot be met. Never follow a symlink to inspect, overwrite or delete a target. Refuse existing unowned files, edited owned files and invalid/foreign manifests; require an explicit recovery workflow rather than overwrite user work. Stage outputs in a safe sibling location and atomically replace individual files where practical; publish the manifest last. Handle interrupted updates deterministically without claiming multi-file atomicity. Delete only stale manifest-owned files whose current digests match their prior manifest, after validating all paths; preserve unrelated files and directories. Incremental generation may reuse an unchanged file only when its input dependency digest, generator/plugin version and relevant options match; it must produce the same bytes and stale-file set as a clean generation. `generate --check` computes the expected manifest and files without writes or deletions and reports missing, modified, unexpected stale owned files and mismatches; it never deletes them. Commit generated files and manifest by default pending ADR, as §6.4 proposes. No upstream OpenAPI rewrite.

## Dependency and CLI proposal

Approved direction (§12.3): `core` has no workspace dependencies; `contracts -> core`; `compiler -> core, contracts`; `runtime -> core, contracts`; `http adapter -> core, contracts`; `tinfra -> core, contracts`; CLI is the outer composition root and may depend on the facade, compiler, runtime, selected adapters and integrations through approved entries. Compiler and runtime never depend on each other or on a concrete adapter; adapters never depend on sibling adapters. The compiler owns generic compilation ports and portable HTTP contract data in contracts; the HTTP adapter owns execution and protocol validation/serialization. An OpenAPI importer/generator implementation must be placed at an approved boundary that does not introduce a prohibited edge; the CLI may compose it with compiler ports. Any new workspace/public entry requires maintainer approval, not this proposal. Manual/raw consumers do not pull compiler, CLI or heavyweight importer dependencies. Local configuration is trusted executable TypeScript, not a sandbox; static compilation itself does not acquire infrastructure.

Proposed CLI (not current functionality):

| Command                     | Behavior                                                                                                                                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tinfra init`               | Explicitly scaffold reviewed project configuration and examples without overwriting existing files; no service startup.                                                                                 |
| `tinfra validate`           | Parse, resolve and validate configuration, selected sources, capabilities, IDs, diagnostics and coverage; no generation, acquisition or target calls.                                                   |
| `tinfra generate [--check]` | Compile static sources and deterministically generate, or check without writes as above.                                                                                                                |
| `tinfra test`               | Run explicitly selected user tests against explicitly bound existing targets; no automatic destructive requests; report assertion, transport and cleanup failures. No general resource runtime implied. |
| `tinfra doctor`             | Report local tool versions, configuration and available capabilities without credentials or network by default; optional probes require explicit permission.                                            |

Use §4.6 exit codes: 0 success, 1 test/assertion failure, 2 configuration/usage/compile error, 3 infrastructure/internal execution failure, 130 cancellation, with precedence cancellation > infrastructure/internal > configuration > assertion. Zero selected tests fail unless explicitly permitted. Structured diagnostics include stable codes, source pointers, related locations and coverage; secrets must be redacted. Static commands do not call the service or start infrastructure, although trusted config imports can themselves perform I/O.

## End-to-end acceptance scenario

A prepared local Go HTTP service owns a checked-in OpenAPI 3.1 YAML document describing `GET /users/{id}`, a 200 JSON user, a 404 JSON error and Bearer authentication. A non-mutating health endpoint and deterministic fixture data allow a consumer's existing runner to execute the scenario against an explicitly supplied local URL and test credential. Import the original spec without editing it, validate all operations and generate a modular client and manifest twice with pinned versions; compare bytes and run `--check`. In a clean installed-package consumer, call the same read operation through aligned manual and generated contracts and assert typed success and declared 404. A controlled malformed-response fixture must produce a response validation diagnostic with status and raw evidence; an explicit invalid request must reach the service via the negative path and preserve the returned status/body. A changed spec or edited/deleted generated file is reported by `--check` without changing files. A separate unsupported-keyword and remote-ref fixture fails with source pointers and no network request. Do not invoke mutation methods as conformance tests. Record actual environment and onboarding time; no target or performance claim follows from this proposal.

Illustrative service contract and existing-runner test (the generated API shown is proposed, not implemented):

```yaml
openapi: 3.1.0
info: { title: Users, version: 1.0.0 }
paths:
  /users/{id}:
    get:
      operationId: getUser
      security: [{ bearerAuth: [] }]
      parameters:
        - { name: id, in: path, required: true, schema: { type: string, minLength: 1 } }
        - { name: expand, in: query, schema: { type: string } }
        - { name: X-Trace, in: header, required: true, schema: { type: string } }
      responses:
        '200':
          description: User
          content:
            application/json:
              schema:
                type: object
                required: [id, name]
                properties: { id: { type: string }, name: { type: string } }
        '404':
          description: Missing user
          content:
            application/json:
              schema:
                type: object
                required: [message]
                properties: { message: { type: string } }
components:
  securitySchemes:
    bearerAuth: { type: http, scheme: bearer }
```

```go
// Illustrative Go handler; a test server supplies a disposable fixture and token.
func users(w http.ResponseWriter, r *http.Request) {
    if r.Header.Get("Authorization") != "Bearer test-token" {
        http.Error(w, "unauthorized", http.StatusUnauthorized)
        return
    }
    id := r.PathValue("id")
    w.Header().Set("Content-Type", "application/json")
    if id == "missing" {
        w.WriteHeader(http.StatusNotFound)
        json.NewEncoder(w).Encode(map[string]string{"message": "missing"})
        return
    }
    json.NewEncoder(w).Encode(map[string]string{"id": id, "name": "Ada"})
}
```

```ts
// Proposed generated facade; test runner and local service are explicitly supplied.
const client = createUsersClient({ baseUrl: testUrl, bearerToken: 'test-token' });
const ok = await client.getUser({
  path: { id: 'a/b' },
  query: { expand: 'roles' },
  headers: { 'X-Trace': 'test-1' },
});
expect(ok.kind).toBe('success');
// The Go fixture separately records and asserts URL-encoded path, query and header.
const missing = await client.getUser({ path: { id: 'missing' }, headers: { 'X-Trace': 'test-2' } });
expect(missing).toMatchObject({
  kind: 'declared-error',
  status: 404,
  error: { message: 'missing' },
});
const invalid = await client.raw.getUser(
  { path: { id: '' }, headers: { 'X-Trace': 'test-3' } },
  { validateRequest: false },
);
expect(invalid.status).toBeDefined();
// A separate controllable fixture responds 200 with {"id": 7}; assert invalid-response and preserved body.
```

The fixture must distinguish percent-encoded slashes from route matching and assert the actual request path, query and header it received. The handler snippet is illustrative; its server setup, deterministic malformed-response branch and route registration belong in the acceptance fixture.

## Work packages and acceptance

1. **Contract and capability model:** review versioned IR, graph resolution, provenance, codecs and identities; type and behavior tests cover recursion, absent/null, async validation, transforms and non-portability without compiler dependency in manual use.
2. **HTTP execution:** implement supported serialization, auth, statuses, media, declared failures, raw evidence, cancellation and explicit negative mode; conformance fixtures cover each matrix row and error path without hidden retries or credential leakage.
3. **Importer:** implement complete matrix, selector coverage and safe local reference resolution; positive and negative fixtures prove each supported/rejected construct, recursion, malformed YAML/JSON and no remote I/O. Unsupported semantics fail with locations.
4. **Generation and drift:** implement reviewed output design, schema graph, stable naming, ownership manifest, race-safe path handling, incremental/full byte equivalence and non-mutating `--check`; test edited files, collisions, traversal, symlinks and interrupted writes. Generated type tests and clean tarball consumer pass.
5. **CLI and vertical slice:** implement only meaningful commands above; exercise the Go authoritative-spec scenario, prove static commands do not acquire resources, verify typed success and failure reporting and preserve user test runner choice.
6. **Distribution and measurement:** validate the manual-only dependency footprint and actual Node/Bun consumers, public entries and ESM declarations; benchmark representative contracts and record reproducible baselines, not performance promises. Phase 1 gate is §23, including deterministic output, explicit failures, non-mutating drift, clean consumer and prepared-project onboarding measurement.

## Evidence, ADR proposals and maintainer decisions

Prior isolated prototypes are **not implementations or approval of this matrix**. Ajv 8.20.0 (MIT), Effect 4.2.0 (MIT), Swagger Parser 13.1.0 (MIT), and openapi-typescript 7.13.0 (MIT) were tried with Node 25.2.1 and Bun 1.3.14. Ajv strict 2020-12 validated one good and three bad inputs against a local recursive schema without modifying inputs. Effect produced the same outcomes with excess-property errors but rejected `unevaluatedProperties` and root `#` in that experiment, with known conversion limitations. Swagger Parser validated and dereferenced a minimal 3.1 document but produced cyclic objects. A minimal openapi-typescript declaration consumer passed a positive and negative type check; no generated client was evaluated. Ajv generation of 10/100 tiny synthetic cases took 16.91/32.11 ms on Node and 19.04/29.60 ms on Bun, producing 34,235/342,424 bytes: single-run observations, not targets or representative benchmarks. Isolated install package counts and sizes were respectively 5/2,844 KiB, 1/87,292 KiB and 15/6,016 KiB, with elapsed times 0.34/0.98/0.99 seconds; environment-dependent, not production dependency estimates. See [Ajv standalone](https://ajv.js.org/standalone.html), [Effect JSON Schema](https://effect.website/docs/v4/schema/json-schema), [oRPC OpenAPI generation](https://orpc.dev/docs/contract/generate-from-openapi), [openapi-typescript](https://openapi-ts.dev/introduction) and [openapi-fetch](https://openapi-ts.dev/openapi-fetch/) for candidate capabilities, not endorsement. Any dependency requires license, security, runtime, compatibility and distribution review and matrix-specific evidence.

Proposed ADRs, all **unapproved**:

- Portable HTTP IR, capability accounting, local executable registry and schema fidelity.
- OpenAPI 3.1 closed-world subset, selector coverage and disabled remote references.
- Validator/importer/generator dependencies, licensing and optional package boundaries.
- Generated facade, naming, ownership manifest, secure writes and default committed artifacts.
- Result/error/raw/negative API, credential binding and explicit target safety.

Maintainer decision register: approve or amend the final matrix and coverage policy; select validator/importer and generation design after conformance and representative benchmarks; decide exact package and public entry ownership consistent with §12.3; define codec and Standard JSON Schema fidelity policy; settle error/result and raw-body limits; choose credential provisioning and redaction; ratify naming/collision mapping and generated-file recovery; approve OS-specific symlink/race-safe implementation; confirm committed-artifact default and compatibility/runtime targets; approve CLI test-runner scope and measured onboarding criteria. No decision in this list has been approved by this document.
