## ADDED Requirements

### Requirement: Fail a session when a binding that had to be used was not

`Tinfra.bind` SHALL accept `expect: { used, reason? }` for any resource kind; `used` receives the outputs of the resource and answers whether it was used. Tinfra SHALL evaluate it once per session, after the code that uses the session finishes and before the resource is released, only for a binding started in that session, and SHALL release every resource even when a check fails.

#### Scenario: The simulator was used

- **WHEN** a binding declares `expect.used` and it resolves to `true` after the tests
- **THEN** the session ends without error

#### Scenario: The simulator was not used

- **WHEN** every test passes but `expect.used` resolves to `false`
- **THEN** `tinfra test` exits with a non-zero code and the resource was released after the check

#### Scenario: The binding was not started

- **WHEN** a session starts only other bindings, for example because `inferNeeds` left this one out
- **THEN** `expect.used` is not called and the session does not fail

### Requirement: Report a failed expectation without hiding the cause

A `used` that returns `false` or rejects SHALL fail with a `TinfraError` coded `expectation_failed` whose message names the binding and includes `reason`; a rejection SHALL be its `cause`. Several failures SHALL be one `AggregateError`. Tinfra SHALL NOT print the outputs of the resource. When the scope closes with `failed: true`, including when `tinfra test` fails, the checks SHALL NOT run.

#### Scenario: The message names the binding

- **WHEN** `expect.used` resolves to `false` with `reason: 'the Core never reached the simulator'`
- **THEN** the error says that binding "was expected to be used during the session" followed by the reason

#### Scenario: The check cannot be made

- **WHEN** `expect.used` throws
- **THEN** the session fails with `expectation_failed` and the thrown error is its cause

#### Scenario: A probe never settles

- **WHEN** `expect.used` has not settled after 30 seconds
- **THEN** the session fails with `expectation_failed`, its cause says the check did not settle, and the resources are still released

#### Scenario: A test already failed

- **WHEN** a test fails and a binding with `expect` was not used
- **THEN** only the test failure is reported and `expect.used` is not called

### Requirement: Check expectations where the resources are released

The check SHALL run once at the end of `tinfra test`, whatever the runner, and when a `start()` scope is disposed, a `session()` scope closes or an on-demand test scope closes. A process that attaches to outputs acquired by a host SHALL NOT run it. A binding that changes per suite or per test (`isolate`, `fresh` or a dependency on one) SHALL NOT declare `expect`: starting it SHALL fail with `isolation_unsupported`.

#### Scenario: Per-scope binding

- **WHEN** `expect` is set on a binding with `fresh: 'test'`
- **THEN** starting it fails with `isolation_unsupported`

#### Scenario: Programmatic session

- **WHEN** a scope from `start()` is disposed and its binding was not used
- **THEN** the disposal fails with `expectation_failed`
