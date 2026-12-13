# Specification Delta

## ADDED Requirements

### Requirement: Report failures with stable codes

Failures raised by the environment SHALL be `TinfraError` values with a stable snake_case `code`, a human-readable message and, when there is one, the original error as `cause`. Codes include `resource_failed`, `dependency_cycle`, `timeout`, `unknown_binding`, `name_taken`, `scope_violation`, `invalid_binding`, `capability_registered`, `missing_resource`, `missing_schema`, `migration_failed` and `missing_output`. This describes implemented behavior (ADR 0010).

#### Scenario: Branch on the failure kind

- **WHEN** a caller starts a binding that does not exist, or two bindings reference each other
- **THEN** the rejection is a `TinfraError` whose `code` is `unknown_binding` or `dependency_cycle` respectively

#### Scenario: Keep the original cause

- **WHEN** a resource fails while it is acquired
- **THEN** the `TinfraError` has code `resource_failed` and carries the original error as `cause`

### Requirement: Bound readiness per binding

A binding MAY declare `timeoutMs` to replace the readiness deadline of its resource. A resource that is not ready within its deadline SHALL fail with code `timeout`, and the session SHALL release what it already acquired. This describes implemented behavior.

#### Scenario: A slow resource gets a longer deadline

- **WHEN** a binding declares a `timeoutMs` longer than the default of its resource
- **THEN** the session waits that long for readiness before failing

#### Scenario: A resource misses its deadline

- **WHEN** a resource is not ready within its deadline
- **THEN** starting fails with a `timeout` error and acquired resources are released

### Requirement: Open nested scopes for a test run

`Tinfra.session(names)` SHALL open the longest-lived scope of a run and acquire the resources of the requested bindings once. `SessionScope.suite(names)` SHALL open the scope of one test file and `suite.test(names)` or `SessionScope.test(names)` that of one test. Closing a scope SHALL release only what that scope opened, innermost first, and SHALL be idempotent. This describes implemented behavior.

#### Scenario: Share resources across files and tests

- **WHEN** two files each open a suite and each runs several tests against the same session
- **THEN** the resources are acquired once by the session, `suite` values are built once per file and `test` values once per test

#### Scenario: Request a binding the session did not open

- **WHEN** a suite or test names a binding whose resource the session did not acquire
- **THEN** opening the scope fails rather than acquiring that resource again

### Requirement: Pass cancellation to provider ports as options

Provider and container ports SHALL receive their cancellation signal as `{ signal }` in an options object, never as a positional argument: `ContainerRuntime.run(spec, { signal })`, `RunningContainer.exec(command, { signal })`, `RunningContainer.remove({ signal })`, `Lease.ready({ signal })`, `Lease.release({ signal })` and `SchemaSource.introspect(outputs, { signal })`. This describes implemented behavior and lets later options be added without breaking implementers.

#### Scenario: Release receives a signal object

- **WHEN** a session releases an owned lease
- **THEN** `Lease.release` is called with an object whose `signal` is the cleanup deadline signal

#### Scenario: A container is removed

- **WHEN** a container resource is released
- **THEN** `RunningContainer.remove` receives `{ signal }`
