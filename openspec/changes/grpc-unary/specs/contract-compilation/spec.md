# Specification Delta

## ADDED Requirements

### Requirement: Import static Protobuf descriptors

For this proposed future capability, the compiler SHALL import a local Protobuf FileDescriptorSet, including its transitive dependencies, into a versioned portable gRPC contract without starting a service or requiring network access. ADR 0005 and LUQU-SPECIFICATION §6 apply; existing HTTP requirements remain unchanged.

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
