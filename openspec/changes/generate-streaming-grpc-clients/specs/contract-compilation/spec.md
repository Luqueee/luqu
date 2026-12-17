## MODIFIED Requirements

### Requirement: Import static Protobuf descriptors

The compiler SHALL import a local Protobuf FileDescriptorSet, including its transitive dependencies, into a versioned portable gRPC contract without starting a service or requiring network access. ADR 0005 and TINFRA-SPECIFICATION §6 apply; existing HTTP requirements remain unchanged.

#### Scenario: Import a unary method

- **WHEN** a local descriptor set contains a supported unary service method and its message dependencies
- **THEN** the resulting contract preserves the method identity and request and response message structure

#### Scenario: Import streaming methods

- **WHEN** a local descriptor set contains server-streaming, client-streaming or bidirectional-streaming methods, whether or not they are selected
- **THEN** the resulting contract records each method with its streaming kind and its request and response message structure

#### Scenario: Preserve supported wire semantics

- **WHEN** a descriptor contains supported field numbers, message references, scalar types, presence, oneof or enum values
- **THEN** the portable contract preserves those distinctions

#### Scenario: Reject an unsupported selected method

- **WHEN** generation selects an unknown method or a method with an unsupported message feature
- **THEN** it fails with a diagnostic identifying the affected method or field rather than emitting a misleading client

#### Scenario: Detect a missing imported descriptor

- **WHEN** a referenced file or message descriptor is absent
- **THEN** import fails with an actionable diagnostic and does not start a service

### Requirement: Generate reproducible gRPC bindings

The generator SHALL produce typed client bindings for unary, server-streaming, client-streaming and bidirectional-streaming methods, and compatible codecs, from supported portable contracts. A generated binding SHALL be the runtime client's `bind` of the descriptor method, so a unary method exposes `call()` and a streaming method exposes `open()`, both typed by the descriptor. Identical descriptor bytes, pinned tool versions and options SHALL yield deterministic artifacts. Generation and drift checking SHALL use the owned-artifact protections of the existing artifact manager, and check mode SHALL NOT mutate files or start services.

#### Scenario: Preserve numeric and presence semantics

- **WHEN** a supported descriptor contains 64-bit integers, optional scalar fields or a oneof
- **THEN** generated types and codecs preserve their values and distinguish the presence cases defined by Protobuf without lossy JavaScript number conversion

#### Scenario: Generate streaming bindings

- **WHEN** a descriptor set contains a bidirectional-streaming method
- **THEN** generation succeeds and the generated client binds that method so `open()` returns the stream handle with message types derived from the descriptor

#### Scenario: Detect drift without writing

- **WHEN** an owned generated binding is missing, edited or differs from the planned output
- **THEN** check mode reports drift without rewriting files
