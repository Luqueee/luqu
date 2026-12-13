# Specification Delta

## ADDED Requirements

### Requirement: Select the resources a test run acquires

`tinfra test` SHALL accept `--only=<binding>[,<binding>...]` (and `testProjects` an `only` list) to host only the named resource bindings and the resources they depend on, and SHALL host every resource when it is absent. A test file that needs a resource the host did not acquire SHALL fail with a `TinfraError` of code `missing_resource` that names the resource. An unknown name SHALL be rejected before any resource is acquired.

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

- **WHEN** the caller runs `tinfra test` without `--only`
- **THEN** every declared resource is acquired, as before

## MODIFIED Requirements

### Requirement: CLI command selection

The CLI SHALL accept `generate`, `test`, `introspect` and `compose` with their supported arguments and reject invalid command forms with usage guidance.

#### Scenario: Reject an unsupported option

- **WHEN** a command receives an unsupported runner, a misplaced `--check`, a misplaced `--only` or an invalid number of names
- **THEN** it fails with usage guidance rather than silently selecting another command

#### Scenario: Select a binding or runner

- **WHEN** the caller runs `tinfra generate [name]` or `tinfra generate --check [name]`
- **THEN** the optional name selects a source binding; `tinfra test` accepts no project name and may select `--runner=vitest` or `--runner=node:test`

#### Scenario: Select the test files

- **WHEN** the caller runs `tinfra test [--runner=...] <file>...`, or calls `testProjects` with `files`
- **THEN** only those files or name filters run (Vitest filters, or `node --test` arguments), and without files every test file runs
