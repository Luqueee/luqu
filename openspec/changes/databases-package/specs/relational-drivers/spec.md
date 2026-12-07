## Purpose

Define how a relational database technology plugs into Luqu: one Effect contract that every driver implements, the guarantees the core gives every driver, the errors every driver reports, and the strict shape every driver package folder has. Describes an explicitly proposed change; none of it is implemented behavior yet. It supersedes the `database-driver` delta of the unarchived change `database-driver-port`, which defined a Promise-only port. Applicable: [ADR 0013](../../../../docs/decisions/0013-infrastructure-importers-and-database-types.md), "Generalize, do not specialize" and "Effect" in `AGENTS.md`.

## ADDED Requirements

### Requirement: Implement a driver as a specification

A relational technology SHALL be supplied as a specification made of a pure dialect (identifier quoting and parameter placeholders) and Promise operations: `connect`, `close`, `query`, `catalog` and the technology-specific isolation operations. Luqu SHALL build the `select`, `count` and `insert` statements from the dialect and check them against the schema.

#### Scenario: Add a technology with a different dialect

- **WHEN** a specification uses another quoting and placeholder style (`?`, backticks)
- **THEN** the same client operations produce valid statements for it, with every value as a parameter, and no change to the core

### Requirement: Run lifecycle in the core

Luqu SHALL close each connection once and run everything that needs lifecycle (scopes, interruption, timeouts, cleanup) with Effect inside the core, so a specification never writes `try/finally` or cancellation plumbing and no Effect type appears in any exported signature. `AbortSignal` SHALL only be given to `connect`; cancelling an operation in flight is done by closing the connection.

#### Scenario: Close once

- **WHEN** a connection is disposed several times
- **THEN** the specification's `close` runs once

### Requirement: Keep one scope per resource

The core SHALL open one scope for each resource that has a client and SHALL acquire the driver connection in it, so that the connection lives as long as the resource and every operation uses it. Releasing the resource SHALL close the connection once, after the operations in flight settle, and a failure while closing SHALL be reported without replacing an earlier error.

#### Scenario: Close once after a failure

- **WHEN** a statement fails and the resource is released afterwards
- **THEN** the connection closes exactly once and the statement error is the one the caller sees

### Requirement: Report broken integrity rules portably

A specification MAY recognize native errors that report a broken integrity rule. Luqu SHALL then fail the operation with a `ConstraintViolation` whose `kind` is `unique`, `foreignKey`, `notNull` or `check`, which names the table and, only when the database says which, the column, keeps the native error as `cause` and never includes a value, a connection URL or a credential in its message. Every other failure SHALL keep the message of the technology.

#### Scenario: Violate a foreign key

- **WHEN** an insert references a row that does not exist
- **THEN** the call fails with a `ConstraintViolation` of kind `foreignKey`, whatever the technology, and nothing is stored

### Requirement: Isolate databases through the contract

The core SHALL own the isolation lifecycle: unique names with a session prefix, one migrated template per session, one copy per scope, removal of every remaining database with the prefix when the session ends, and never dropping a database it did not create. A specification SHALL only provide `adminUrl`, `databaseUrl`, `check`, `createTemplate`, `copy`, `drop` and `list` for its technology. The migration command SHALL be run by the core, not by drivers.

#### Scenario: Add a second technology

- **WHEN** a second driver implements the four isolation operations
- **THEN** `isolate: 'test'` works for it with no change to the core and with the same cleanup guarantees as the first

### Requirement: Give every driver the same shape

Each driver folder of the package SHALL contain exactly `index.ts`, `driver.ts`, `dialect.ts`, `catalog.ts`, `isolation.ts`, `errors.ts` and, when it loads a client library lazily, `loader.ts`; and its tests SHALL mirror them under `test/<driver>/` with a mandatory `conformance.test.ts` that runs the shared conformance suite. The architecture check SHALL fail when a file is missing, unexpected or untested, and `dialect.ts` SHALL perform no I/O.

#### Scenario: Add a file that is not part of the shape

- **WHEN** a driver folder contains a file with another name
- **THEN** `bun run check:architecture` fails naming the folder, the file and the allowed names

#### Scenario: Skip the conformance test

- **WHEN** a driver folder has no `conformance.test.ts`
- **THEN** `bun run check:architecture` fails naming the missing test

### Requirement: Keep technologies out of the core and the container package

The core and `@luqu/containers` SHALL NOT import a client library of a database. Containerized resources SHALL receive their driver as a value from `@luqu/databases`, and importing `@luqu/databases` SHALL load no client library until a driver connects.

#### Scenario: Import without the client library

- **WHEN** a project that does not install `pg` imports `@luqu/databases` and `@luqu/containers`
- **THEN** the import succeeds and a missing library is reported only when a PostgreSQL driver connects, naming the library to install
