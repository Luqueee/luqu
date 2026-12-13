# Specification Delta

## ADDED Requirements

### Requirement: Keep the database of a failed test

A binding isolated per `'test'` or `'suite'` SHALL accept `keep: 'on-failure'`. When a test that used it fails, Tinfra SHALL NOT drop its private database and SHALL report on standard error the test name and how to connect to it; databases of tests that passed are dropped as before. This describes a proposed change, not implemented behavior.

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
