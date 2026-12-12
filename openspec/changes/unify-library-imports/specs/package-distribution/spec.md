## ADDED Requirements

### Requirement: One library entry for non-runner capabilities

`luqu` SHALL expose all library capabilities from its root, including `http.client` and `grpc.client`. Only `luqu/vitest` and `luqu/node-test` SHALL remain as package subpaths. Importing the root SHALL NOT require either runner or the optional gRPC transport. The CLI, Kit and workspace adapters remain separate packages.

#### Scenario: Consumers import a mixed environment

- **WHEN** a project imports `luqu`, `service`, `http`, `grpc`, `docker`, `postgres` and `playwright` from `luqu`
- **THEN** the imports resolve together without loading optional runners or opening resources

#### Scenario: A generated client uses the public entry

- **WHEN** Luqu emits a client or a web model registry
- **THEN** its Luqu imports and module augmentations target `luqu`, not a removed capability subpath
