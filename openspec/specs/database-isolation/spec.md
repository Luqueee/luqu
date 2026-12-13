# database-isolation Specification

## Purpose

Describe giving each test, or each test file, its own private database inside a database server that the whole session shares, without the user writing or maintaining any setup or cleanup.

## Requirements

### Requirement: Isolate a database binding per test or suite

A binding of a resource that holds data SHALL accept `isolate: 'test' | 'suite'`. A test then receives, for that binding, outputs that point to a private database that exists only for that test (`'test'`) or that test file (`'suite'`); a typed client of the binding reads that same private database. Without `isolate` the binding behaves as today.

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

Planning SHALL reject isolating a borrowed resource. A value of a longer-lived scope that needs an isolated binding, directly or through a dependent resource, SHALL be rejected. A borrowed dependent SHALL NOT be restarted against a private copy.

#### Scenario: A borrowed database

- **WHEN** a binding is redefined with `external(...)` and is isolated
- **THEN** planning fails with `isolation_unsupported` and nothing is created on that server

#### Scenario: A longer-lived value needs it

- **WHEN** a `suite` value needs a binding isolated per `'test'`, directly or through a dependent service
- **THEN** Tinfra rejects the value and explains that the binding changes for every test

#### Scenario: A service depends on the isolated database

- **WHEN** an owned service references an isolated binding in its environment
- **THEN** Tinfra accepts it and opens the service in the isolation scope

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

### Requirement: Keep the database of a failed test

A binding isolated per `'test'` or `'suite'` SHALL accept `keep: 'on-failure'`. When a test that used it fails, Tinfra SHALL NOT drop its private database and SHALL report on standard error the test name and how to connect to it; databases of tests that passed are dropped as before.

#### Scenario: A test fails

- **WHEN** a test with an isolated, kept binding throws
- **THEN** its database still exists after the test and standard error names the test and gives the connection URL

#### Scenario: A test passes

- **WHEN** a test with an isolated, kept binding passes
- **THEN** its database is dropped as without `keep`

#### Scenario: What counts as a failure

- **WHEN** a test body throws
- **THEN** the test failed; a test that a runner abandons without its body settling, such as a runner timeout, is not detected

#### Scenario: A file with one failure

- **WHEN** the binding is isolated per `'suite'` and one of two tests of the file fails
- **THEN** the shared database of that file is kept

### Requirement: Wait before removing what was kept

When the tests of `tinfra test` have finished and some databases were kept, Tinfra SHALL list them and, when standard input and output are an interactive terminal, SHALL wait for Enter before releasing the session. When the terminal is not interactive it SHALL list them and release at once. The exit status SHALL be the one the test run would have had.

#### Scenario: Interactive run with a failure

- **WHEN** `tinfra test` finishes with a kept database in an interactive terminal
- **THEN** it lists the database and waits for Enter, then removes the session

#### Scenario: Continuous integration

- **WHEN** the same run has no interactive terminal
- **THEN** it lists the kept databases and releases immediately, and the databases are removed with the session

### Requirement: Refuse a keep that cannot work

Planning SHALL reject `keep` without `isolate` with an `invalid_binding` error, and a resource that cannot keep a copy with `isolation_unsupported`. Passing `keep` SHALL NOT change what a test sees. The kept connection URL SHALL be written only for a binding that asked for `keep`, because it carries the credentials of the session's own resource.

#### Scenario: Keep without isolate

- **WHEN** a binding sets `keep: 'on-failure'` without `isolate`
- **THEN** declaring it fails with `invalid_binding`

#### Scenario: A resource that cannot keep

- **WHEN** the isolated resource offers no way to keep a copy
- **THEN** planning fails with `isolation_unsupported` naming the binding

### Requirement: Close a scope as failed

A scope SHALL accept `close({ failed: true })`, which keeps the data of its `keep` bindings; `close()` keeps its current meaning. Tinfra's own test wrapper SHALL close a test scope as failed when the test body throws.

#### Scenario: Manual scopes

- **WHEN** a program closes a test scope with `close({ failed: true })`
- **THEN** its kept databases remain and are listed to the host like any other

### Requirement: Start dependent resources against the private copy

Owned resources that depend on an isolated binding SHALL start in its scope, after the private copy is available. The dependency is transitive. A resource depending on both a test-isolated and a suite-isolated binding SHALL start per test. Dependencies unaffected by isolation SHALL stay shared. Scope cleanup SHALL release dependent resources before dropping the private database, including on startup or test failure.

#### Scenario: A transitive dependent uses the same private database

- **WHEN** Checkout calls Billing and Billing references a test-isolated database
- **THEN** each test gets private Checkout and Billing processes connected to its own database, without starting either process in the shared host

#### Scenario: A suite shares its private dependent service

- **WHEN** two tests in one file request an owned service that depends on a suite-isolated database
- **THEN** both tests reuse the service and database of that file, and another file gets different instances

#### Scenario: Starting a dependent service fails

- **WHEN** a dependent service fails to start after the database fork succeeds
- **THEN** Tinfra releases any started dependents before dropping the fork and reports the startup failure
