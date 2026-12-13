## MODIFIED Requirements

### Requirement: A manifest is data that is checked before it is rendered

A manifest SHALL describe bindings as data: services, containers, databases and what each needs from the others. Before anything is rendered, validation SHALL reject duplicate or unsafe names, dependency cycles, a reference to an output the target does not have, unsupported database engines, absolute paths and paths that leave the project root. Each rejection SHALL say what to change.

#### Scenario: A cycle

- **WHEN** two bindings need each other
- **THEN** validation fails naming both and the cycle

#### Scenario: A session service on a per-test database

- **WHEN** a service needs a database isolated per test
- **THEN** validation accepts the dependency so Tinfra can start the service in the test scope

#### Scenario: An unsupported engine

- **WHEN** a manifest asks for a database engine Tinfra has no resource for
- **THEN** validation says so and suggests the generic container resource
