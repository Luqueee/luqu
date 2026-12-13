## ADDED Requirements

### Requirement: Start a resource afresh per test or suite

A binding of a resource that Tinfra starts SHALL accept `bind(..., { fresh })` with `'test'` or `'suite'`. Tinfra SHALL then start a new instance of the resource, with its own outputs, in every scope of that kind, and release it when the scope closes, even if a test failed. A resource that depends on a fresh binding SHALL start afresh in the same scope, as it does for an isolated binding. The shared session SHALL NOT start the resource unless a session-level binding needs it.

#### Scenario: Two tests, two servers

- **WHEN** two tests of a `fresh: 'test'` store write the same key
- **THEN** each reads its own value from a different instance with a different `url`, and both instances are released when their tests end

#### Scenario: A service depends on the fresh store

- **WHEN** an owned service references a `fresh: 'test'` binding in its environment
- **THEN** the service starts in each test against that test's instance

#### Scenario: A failed test

- **WHEN** a test fails
- **THEN** its instance is released as for a passing one

### Requirement: Refuse a fresh binding that would mislead or harm

Planning SHALL reject `fresh` on a borrowed resource, on a binding that is also `isolate`d or `keep`t, and a value of a longer-lived scope that needs a fresh binding, with the code `isolation_unsupported` or `scope_violation` as for `isolate`.

#### Scenario: A borrowed resource

- **WHEN** a binding is redefined with `external(...)` and is `fresh`
- **THEN** planning fails with `isolation_unsupported` and nothing is started

#### Scenario: Fresh and isolated together

- **WHEN** a binding sets both `fresh` and `isolate`
- **THEN** planning fails and says to choose one

### Requirement: Keep the typed client working on a fresh binding

A fresh binding that offers a client SHALL hand each scope a client of that scope's instance and dispose it before the instance is released.

#### Scenario: Store client per test

- **WHEN** a `fresh: 'test'` Redis binding is bound with `store: true`
- **THEN** `client` of each test talks to that test's server and is closed before its container is removed
