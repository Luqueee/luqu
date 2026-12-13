## ADDED Requirements

### Requirement: Request test bindings once

A Tinfra test run SHALL accept an inferred binding pattern when the project opts into inference. Explicit `needs` SHALL remain supported. Only the bindings requested directly SHALL be passed to the test; dependencies declared by resources or values SHALL be acquired transitively.

#### Scenario: An inferred test uses an alias

- **WHEN** a managed Tinfra test requests `{ sql: db }`
- **THEN** the callback receives the typed `sql` binding under the local name `db`

### Requirement: Request bindings on demand outside the managed runner

A standalone test SHALL be able to request a typed binding with `use(name)` or a typed tuple of bindings with `use(names)`, in input order. The test SHALL reuse shared resources across requests and close the scopes it owns on success and failure.

#### Scenario: Get a tuple with a shared dependency

- **WHEN** a standalone test calls `use(['checkout', 'sql'])` and both depend on PostgreSQL
- **THEN** it receives the typed checkout client and SQL connection in that order, using one PostgreSQL instance

#### Scenario: Request resources one at a time

- **WHEN** a standalone test requests `checkout` first and `sql` later
- **THEN** the SQL connection uses the PostgreSQL instance already acquired for Checkout
