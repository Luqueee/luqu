# @luqu/compiler

Optional OpenAPI import and generated-client tooling. Manual HTTP contracts and raw HTTP execution do not require this package. The initial vertical slice supports only its documented subset and rejects unsupported features; see ADR 0003. Public API and distribution artifacts require maintainer review.

The internal compilation interface composes typed importers and generators without a global registry. OpenAPI produces the portable HTTP contract; the HTTP generator consumes that contract rather than the source document. JSON Schema graph processing and filesystem artifact ownership are separate modules. Generators produce in-memory files; ownership checks, writes and non-mutating drift checks belong to the artifact module.

Generated clients import `@luqu/http` and `ajv/dist/2020.js` at runtime. The consuming project must declare and install `@luqu/http` and the compatible pinned version `ajv@8.17.1` as direct production dependencies; installing the compiler alone does not provide dependencies for generated code. Manual HTTP clients do not require the compiler or Ajv. Operation IDs `raw` and `result` are reserved for the generated facade and are rejected during generation.

The OpenAPI 3.1 importer supports GET, POST, PUT, PATCH and DELETE operations with named scalar path, query and header parameters, and scalar arrays in query parameters using `form`/`explode: true`. Query and header parameters may be optional. JSON request bodies may be required or optional (GET bodies are unsupported); responses use explicit numeric statuses and either JSON schemas or no body. References retain their original source and JSON pointer. Operations using only GET path parameters retain the existing flat argument; other operations accept an object with `path`, `query`, `headers` and `body` locations, omitting unused or optional locations as appropriate.

Cookie parameters, object-valued parameters, array path or header parameters, other serialization styles, non-JSON bodies, security declarations and unsupported OpenAPI fields are rejected rather than silently ignored. Authentication can instead be configured on the HTTP client.

The existing Promise APIs remain the public interface. Internal Effect adapters expose typed errors and preserve their causes. The importer can obtain document sessions through `DocumentService` and `DocumentLive`; the underlying parser and generator operations do not currently support cooperative cancellation. Artifact filesystem operations are composed with Effect behind Promise boundaries. See ADR 0005 for the approved direction and limitations.

`importDescriptorSet(path, { roots, methods? })` imports a local binary Protobuf
`FileDescriptorSet` produced with transitive imports included. The file must resolve
inside an explicit root and be at most 1 MiB. The result records the descriptor
SHA-256, source file names, service and method identities, interaction kinds and
message wire semantics, including recursive references, oneofs and 64-bit scalar
types. Proto2 and proto3 descriptors are supported, including reserved names and
number ranges. Editions, groups, extensions and descriptor options other than
file `go_package`, field `packed`, message `map_entry` and enum `allow_alias` are
rejected with a diagnostic.
Supplying fully qualified `methods` validates that each selected method exists
and is unary; unselected streaming methods remain in the contract.
Import does not start a service or access a network.
Failures reject with `DescriptorImportError` and preserve their cause.

Static source discovery lives in `@luqu/discovery`, `@luqu/discovery-ts` (Express), and `@luqu/discovery-go` (Fiber and Gin). They produce the same portable HTTP contract as OpenAPI. `@luqu/codegen` owns generation and artifacts; this package continues to export the existing Promise APIs for OpenAPI and generated clients.
