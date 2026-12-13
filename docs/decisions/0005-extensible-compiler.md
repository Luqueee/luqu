# 0005 — Extensible compiler composition

Status: accepted by the maintainer; implementation limitations are documented below.

## Decision

The optional compiler separates typed importer and generator interfaces, generic orchestration, JSON Schema processing, and artifact management. OpenAPI interpretation produces the portable HTTP representation in `@tinfra/contracts`; HTTP generation consumes that representation rather than an OpenAPI document. Portable JSON Schema types belong to the separate `json-schema` contracts module, not HTTP. Generated client code may depend on the HTTP adapter; the compiler itself may not. Manual HTTP remains independent of the compiler.

Importers and generators carry independent input, output, error and Effect environment types. Static composition preserves these relationships; no heterogeneous runtime registry is claimed to do so. The initial portable envelope retains the existing version, protocol and sources. Contract identity and capability metadata need an explicit versioned model before they can be required; they must not be invented from filesystem paths. Ordinary APIs remain Promise-based, and new public declarations require review.

Effect is the default for operational coordination, not pure algorithms. Service and Layer boundaries are introduced only for actual replaceable dependencies. The importer obtains document sessions through `DocumentService` and `DocumentLive`; the initial importer and generator adapters wrap existing Promise implementations and preserve causes. These underlying operations are not cooperatively cancellable. The HTTP adapter composes declared operations using Effect and converts to Promises at its execution boundary; raw GET uses Fetch directly. Artifact filesystem operations are composed with Effect behind Promise APIs. Output checks and writes remain subject to filesystem time-of-check/time-of-use races and per-file rather than whole-plan atomicity; no stronger guarantee is claimed.

Registered nested modules and platform and Effect execution checks supplement existing architecture rules. Static analysis does not sandbox trusted plugins or prove transitive purity; review and behavioral tests remain required. Compiler dependencies and performance characteristics must be measured before broader support or performance claims.
