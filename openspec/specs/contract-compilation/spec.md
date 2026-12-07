## Purpose

Describe supported OpenAPI import, portable HTTP contracts and generated artifacts. Evidence: `packages/compiler/README.md`, `packages/codegen/README.md`, `packages/compiler/test/importers/openapi/` and `packages/codegen/test/`.

## Requirements

### Requirement: Import the supported OpenAPI subset

The compiler SHALL import the documented OpenAPI 3.1 subset into portable HTTP contracts and reject unsupported features rather than silently ignoring them.

#### Scenario: Import supported operations

- **WHEN** a document contains supported GET, POST, PUT, PATCH or DELETE operations with named scalar path, query or header parameters, supported query arrays, JSON bodies and explicit numeric responses
- **THEN** the importer produces portable operations retaining parameter locations, requiredness and schema references

#### Scenario: Reject unsupported serialization

- **WHEN** a document uses cookie parameters, unsupported serialization styles, non-JSON bodies, security declarations or remote references
- **THEN** import fails rather than silently omitting those features

### Requirement: Generate HTTP clients

The generator SHALL produce HTTP clients from a portable contract without starting services or reading framework source. Generated clients SHALL use `@luqu/http` and `ajv@8.17.1` as runtime dependencies.

#### Scenario: Generate a facade

- **WHEN** a portable contract contains supported operations
- **THEN** generation produces typed client artifacts whose operations use the HTTP adapter and schema validation

#### Scenario: Reserved operation names

- **WHEN** an operation ID is `raw` or `result`
- **THEN** generation rejects the ID because those names belong to the facade

### Requirement: Manage generated artifacts

The artifact layer SHALL manage generated file ownership and provide writes and non-mutating drift checks separately from in-memory generation.

#### Scenario: Detect generated drift

- **WHEN** generated content differs from an existing artifact or the artifact is missing
- **THEN** the check identifies the drift without writing the generated file

### Requirement: Emit OpenAPI from a portable contract

The code generator SHALL be able to produce an in-memory OpenAPI 3.1 YAML document from the portable contract, representing schemas as components and preserving supported operations and responses.

#### Scenario: Emit a discovered contract

- **WHEN** a portable contract is passed to `generateOpenApi` with a title
- **THEN** it produces `openapi.yaml` with info version `1.0.0` without starting the application

### Requirement: Generate contracts for source-backed bindings

The CLI SHALL discover sources declared on bindings of the exported `luqu` object and generate `.luqu/<name>/contract.ts`. A configured OpenAPI output requires a source. The generated contract can be imported and bound to the resource to provide its typed client.

#### Scenario: Check a source-backed binding

- **WHEN** `luqu generate --check` processes a source-backed binding
- **THEN** it reports a missing or changed contract or configured OpenAPI output without writing either

#### Scenario: Select a nonexistent source binding

- **WHEN** a caller selects a name that is not a source-backed binding
- **THEN** configuration loading reports an unknown source binding

The CLI contract writer is separate from the manifest-based artifact manager below: it does not check the previous generated contract against a manifest or reject a handwritten `contract.ts` before replacement.

### Requirement: Protect owned artifact paths

The artifact manager SHALL record generator, dependencies, sources and SHA-256 digests in a versioned manifest. It SHALL refuse to overwrite or remove files not owned by the previous manifest or whose content no longer matches it, and reject manifests owned by another generator. Paths SHALL stay beneath a real output directory and reject traversal, symbolic links and non-file targets. Writes use temporary files and rename per file, not a transaction over the entire output set.

#### Scenario: An owned artifact was edited

- **WHEN** a generated file has been modified since the previous manifest
- **THEN** writing fails without overwriting or deleting that file

#### Scenario: An obsolete owned artifact remains

- **WHEN** a previously owned, unchanged file is absent from the new generation plan
- **THEN** check mode reports it as drift without deleting it and write mode removes it

#### Scenario: A path escapes the output root

- **WHEN** a generated path contains traversal or encounters a symbolic link
- **THEN** the artifact manager rejects it rather than writing through it

### Requirement: Preserve source authority and generated OpenAPI ownership

Static generation SHALL NOT start managed services. The optional CLI OpenAPI output SHALL be project-relative, reject symbolic links and refuse to overwrite a file without its Luqu-generated header. This output is distinct from the artifact manifest manager and does not imply ownership of an imported OpenAPI source.

#### Scenario: A handwritten OpenAPI file exists at the output

- **WHEN** configured OpenAPI output points to a file without the generated header
- **THEN** Luqu refuses to overwrite it

#### Scenario: Check generated outputs

- **WHEN** a generated artifact or manifest is missing, changed or obsolete
- **THEN** the artifact check reports sorted drift without rewriting files

Evidence: [ADR 0003](../../../docs/decisions/0003-http-contract-vertical-slice.md), [ADR 0005](../../../docs/decisions/0005-extensible-compiler.md), [artifact manager](../../../packages/codegen/src/artifacts/manage.ts), [artifact tests](../../../packages/codegen/test/artifacts/manage.test.ts), [binding preparation](../../../packages/luqu/src/cli/prepare.ts), [OpenAPI output](../../../packages/luqu/src/cli/openapi.ts). Parser and generator operations do not currently support cooperative cancellation; the manifest is not a guarantee of transaction-wide atomicity.

### Requirement: Import static Protobuf descriptors

The compiler SHALL import a local Protobuf FileDescriptorSet, including its transitive dependencies, into a versioned portable gRPC contract without starting a service or requiring network access. ADR 0005 and LUQU-SPECIFICATION §6 apply; existing HTTP requirements remain unchanged.

#### Scenario: Import a unary method

- **WHEN** a local descriptor set contains a supported unary service method and its message dependencies
- **THEN** the resulting contract preserves the method identity and request and response message structure

#### Scenario: Preserve supported wire semantics

- **WHEN** a descriptor contains supported field numbers, message references, scalar types, presence, oneof or enum values
- **THEN** the portable contract preserves those distinctions

#### Scenario: Reject an unsupported selected method

- **WHEN** generation selects a streaming method or an unsupported message feature
- **THEN** it fails with a diagnostic identifying the affected method or field rather than emitting a misleading client

#### Scenario: Detect a missing imported descriptor

- **WHEN** a referenced file or message descriptor is absent
- **THEN** import fails with an actionable diagnostic and does not start a service

### Requirement: Generate reproducible unary gRPC bindings

The generator SHALL produce typed unary client bindings and compatible codecs from supported portable contracts. Identical descriptor bytes, pinned tool versions and options SHALL yield deterministic artifacts. Generation and drift checking SHALL use the owned-artifact protections of the existing artifact manager, and check mode SHALL NOT mutate files or start services.

#### Scenario: Preserve numeric and presence semantics

- **WHEN** a supported descriptor contains 64-bit integers, optional scalar fields or a oneof
- **THEN** generated types and codecs preserve their values and distinguish the presence cases defined by Protobuf without lossy JavaScript number conversion

#### Scenario: Detect drift without writing

- **WHEN** an owned generated binding is missing, edited or differs from the planned output
- **THEN** check mode reports drift without rewriting files
