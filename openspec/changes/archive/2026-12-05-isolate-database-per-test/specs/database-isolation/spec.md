# Specification Delta

## Purpose

Describe giving each test, or each test file, its own private database inside a database server that the whole session shares, without the user writing or maintaining any setup or cleanup. This capability is proposed; none of it is implemented yet.

## ADDED Requirements

### Requirement: Isolate a database binding per test or suite

A binding of a resource that holds data SHALL accept `isolate: 'test' | 'suite'`. A test then receives, for that binding, outputs that point to a private database that exists only for that test (`'test'`) or that test file (`'suite'`); a typed client of the binding reads that same private database. Without `isolate` the binding behaves as today. This describes a proposed change, not implemented behavior.

#### Scenario: Each test sees only its own data

- **WHEN** two tests use an isolated binding and the first writes a row
- **THEN** the second does not see that row, and the first test's database no longer exists once its scope closes

#### Scenario: One database per file

- **WHEN** the binding is isolated with `'suite'` and two tests of the same file use it
- **THEN** both see the same private database, and another file gets a different one

### Requirement: Prepare the schema once per session

When the isolated resource declares a migration command, Tinfra SHALL run it once per session against a private template database that no test uses and nobody else is connected to, and SHALL create every private database as a copy of that template. When no migration command is declared, private databases SHALL start empty. The template SHALL be removed when the session ends.

#### Scenario: Copies carry the migrated schema

- **WHEN** a migration command is declared and a test starts
- **THEN** its private database already contains the migrated tables and seed data, and the migration did not run again for that test

#### Scenario: The migration fails

- **WHEN** the migration command fails
- **THEN** starting fails with a `migration_failed` error, the half-built template is removed and no test runs

### Requirement: Remove every private database

Tinfra SHALL name private databases uniquely with a prefix that identifies the session, SHALL close its own connections and drop each one when its scope closes even if the test failed, and SHALL drop every remaining database with the session prefix when the session is released. It SHALL never drop a database it did not create, and SHALL never put connection URLs or passwords in messages.

#### Scenario: A test fails

- **WHEN** a test fails after using an isolated database
- **THEN** the database is dropped and the test failure is reported unchanged

#### Scenario: A worker is killed

- **WHEN** a worker dies before its scope closes
- **THEN** its database is dropped when the session is released, because it carries the session prefix

#### Scenario: Open connections at the end of a test

- **WHEN** code under test left a connection open to its private database
- **THEN** the database is still dropped, forcing that connection closed

### Requirement: Refuse isolation that would mislead or harm

Planning SHALL reject an isolated binding that another resource depends on, with an `isolation_unsupported` error naming that resource, because a running service would keep using the shared database while the test uses its private copy. Planning SHALL also reject isolating a borrowed resource, which Tinfra must not modify. A value of a longer-lived scope that needs an isolated binding SHALL be rejected with a message that says the binding changes per test or file.

#### Scenario: A service depends on the isolated database

- **WHEN** a service references an isolated binding in its environment
- **THEN** planning fails with `isolation_unsupported` naming the service, before anything starts

#### Scenario: A borrowed database

- **WHEN** a binding is redefined with `external(...)` and is isolated
- **THEN** planning fails with `isolation_unsupported` and nothing is created on that server

#### Scenario: A longer-lived value needs it

- **WHEN** a `suite` value needs a binding isolated per `'test'`
- **THEN** the declaration fails and the message explains that the database changes for every test

### Requirement: Fail early and clearly when isolation cannot work

Tinfra SHALL check at start, before any test runs, that the optional `pg` driver is installed, that the server is PostgreSQL 13 or later, and that the connecting role may create databases, and SHALL report the missing driver, version or privilege in the error. Creation and drop SHALL respect the cancellation signal and the binding's `timeoutMs`.

#### Scenario: The driver is missing

- **WHEN** `pg` is not installed and a binding is isolated
- **THEN** starting fails telling the user to install `pg`, not at the first test

#### Scenario: An old server

- **WHEN** the server is older than PostgreSQL 13
- **THEN** starting fails stating the minimum version

#### Scenario: No `CREATEDB` privilege

- **WHEN** the role cannot create databases
- **THEN** starting fails naming the privilege, without the URL or password

### Requirement: Work without a host process

When an environment is started directly with `Tinfra.start` or `Tinfra.session`, without `tinfra test` hosting resources, Tinfra SHALL prepare the template in the same process and remove it when that environment closes.

#### Scenario: Library mode

- **WHEN** a program starts an environment with an isolated binding without `tinfra test`
- **THEN** the template is created in that process and removed when the environment is disposed
