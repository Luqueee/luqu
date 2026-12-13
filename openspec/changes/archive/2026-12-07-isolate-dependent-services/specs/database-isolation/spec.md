## MODIFIED Requirements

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

## ADDED Requirements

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
