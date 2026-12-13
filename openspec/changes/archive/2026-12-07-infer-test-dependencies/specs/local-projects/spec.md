## MODIFIED Requirements

### Requirement: Select the resources a test run acquires

`tinfra test` SHALL accept `--only=<binding>[,<binding>...]` (and `testProjects` an `only` list). By default it SHALL host every resource. With `testing({ inferNeeds: true })` it SHALL host only the inferred bindings and their dependencies, unless overridden by `--only`. An unknown name SHALL be rejected before acquiring resources. If a test needs a resource the host did not acquire, it SHALL fail with `missing_resource` naming that resource.

#### Scenario: Host a subset

- **WHEN** the caller runs `tinfra test --only=api` and `api` depends on `db` while `cache` is unrelated
- **THEN** `api` and `db` are acquired, `cache` is not started, and all are released when the run ends

#### Scenario: A test needs a resource that was not selected

- **WHEN** a test needs `cache` and the run was started with `--only=api`
- **THEN** the test fails with a `missing_resource` error naming `cache`

#### Scenario: Reject an unknown name

- **WHEN** the caller runs `tinfra test --only=missing`
- **THEN** it fails with an `unknown_binding` error before acquiring any resource

#### Scenario: Default selection

- **WHEN** the caller runs `tinfra test` without `--only` and the project has not enabled inference
- **THEN** every declared resource is acquired

#### Scenario: Infer the resources of selected files

- **WHEN** inference is enabled and a selected Tinfra test destructures `{ api, sql: db }` in its callback without an explicit `needs` array
- **THEN** the callback receives `api` and `sql`, and the CLI hosts their dependencies but does not host unrelated resources

#### Scenario: Reject dynamic argument keys

- **WHEN** an inferred callback uses a rest or computed property in its binding pattern
- **THEN** the CLI reports the unsupported declaration rather than guessing which resources to host
