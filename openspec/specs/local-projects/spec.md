## Purpose

Describe project configuration, generation and execution of local service projects. Evidence: `packages/luqu/README.md`, `packages/runtime/README.md`, `tests/projects/` and `packages/cli/test/commands/`.

The `luqu` object is the supported configuration path. Evidence also includes `packages/cli/src/`, `packages/cli/test/commands/generated.test.ts`, `tests/projects/lifecycle/openapi.test.ts`, and ADRs `docs/decisions/0006-http-methods-and-parameters.md` and `0012-luqu-object.md`. Other infrastructure capabilities are specified separately. ADR 0012's legacy-configuration transition is superseded by its removal in the implementation.

## Requirements

### Requirement: Configure local service projects

A project SHALL use a `luqu` object to describe named bindings, optional source selections and direct process commands, and SHALL resolve service URL references within each run. Configuration is trusted executable code.

#### Scenario: Resolve a service dependency

- **WHEN** a service environment references another named service
- **THEN** the referenced service starts first and its run-specific URL is supplied to the dependent

#### Scenario: Validate a project

- **WHEN** configuration is not a `luqu` object, a selected source binding does not exist, or a source-backed binding has an invalid name
- **THEN** loading or generation fails with a diagnostic; evaluating the configuration itself remains trusted code execution

#### Scenario: Register source adapters

- **WHEN** trusted configuration supplies third-party source adapters
- **THEN** each adapter must expose its kind, version, discovery and fingerprint functions, and duplicate kinds, including built-in kinds, are rejected

#### Scenario: Select a source

- **WHEN** a local project selects an Express, Fastify, Fiber, Gin or registered custom source
- **THEN** discovery uses that adapter; an unknown kind or a service with no selected operations fails with a diagnostic

### Requirement: Wait for local services

The runtime SHALL start direct child commands, accept a `LUQU_READY http://127.0.0.1:<port>` announcement and require the configured HTTP readiness check to succeed before starting dependents.

#### Scenario: Wait for readiness

- **WHEN** a process announces its loopback URL but its configured HTTP check has not succeeded
- **THEN** dependents do not start yet

#### Scenario: Release a process

- **WHEN** a scoped environment is released
- **THEN** the runtime releases owned direct children; it does not claim ownership of arbitrary descendants or recovery after host failure

#### Scenario: Run a direct process

- **WHEN** a service process is configured
- **THEN** its command is an executable and argument array, its working directory is resolved against the project root, and service environment references are resolved per run

### Requirement: Generate and check project clients

`luqu generate` SHALL prepare configured source-backed binding contracts without starting services. `luqu generate --check` SHALL regenerate in memory and report missing or stale generated files without writing them, including configured OpenAPI files.

#### Scenario: Check a project in CI

- **WHEN** a project's generated client file is missing or stale
- **THEN** check mode fails and lists the affected files without rewriting them

#### Scenario: Generate a source-backed binding

- **WHEN** a `luqu` object binding declares a source
- **THEN** generation writes `.luqu/<name>/contract.ts` and any configured OpenAPI output, and check mode reports either path if missing or stale without writing; discovery caches are separate from generated artifacts

#### Scenario: Protect an OpenAPI output

- **WHEN** a configured OpenAPI output is outside the project, is a symbolic link, or an existing file lacks the generated-by-Luqu header
- **THEN** generation refuses it rather than overwriting a handwritten or external file; output directories that resolve through symbolic links are rejected on write

#### Scenario: Cache source discovery

- **WHEN** an adapter provides a usable source fingerprint and the source has not changed
- **THEN** generation may reuse its discovery cache; an adapter can disable caching by returning `undefined`

### Requirement: Execute a project

`luqu test` SHALL host the project's resources once rather than once per worker, pass their outputs to the runner and release the host after execution.

#### Scenario: Use a generated client in a project test

- **WHEN** a source-backed service binding supplies its generated contract and a test requests that binding
- **THEN** the fixture provides a typed HTTP client whose response validation follows the HTTP adapter contract

#### Scenario: Invoke project commands programmatically

- **WHEN** a caller uses `@luqu/cli`
- **THEN** `generateProjects` and `checkProjects` accept the documented source-binding selection, working directory and cancellation options, and `testProjects` accepts working directory, runner and cancellation options

#### Scenario: Report programmatic generation and drift

- **WHEN** `generateProjects` or `checkProjects` is called
- **THEN** it returns generated paths or stale paths per source binding respectively; `checkProjects` returns drift rather than throwing merely because files are stale

#### Scenario: Report CLI drift

- **WHEN** `luqu generate --check` finds missing or changed artifacts
- **THEN** the CLI fails with the affected paths and an instruction to run generation; when none are stale it reports the project as up to date

#### Scenario: Run an object-based project

- **WHEN** `luqu test` loads a `luqu` object
- **THEN** it hosts the resources once, passes their outputs to the selected runner, defaults to Vitest, supports `--runner=node:test`, and closes the host after execution

#### Scenario: Cancel programmatic execution

- **WHEN** an `AbortSignal` is supplied to a programmatic command
- **THEN** it is propagated to discovery and execution, and aborted source-binding iteration stops rather than starting the next binding

### Requirement: CLI command selection

The CLI SHALL accept `generate`, `test`, `introspect` and `compose` with their supported arguments and reject invalid command forms with usage guidance.

#### Scenario: Reject an unsupported option

- **WHEN** a command receives an unsupported runner, a misplaced `--check`, a misplaced `--only` or an invalid number of names
- **THEN** it fails with usage guidance rather than silently selecting another command

#### Scenario: Select a binding or runner

- **WHEN** the caller runs `luqu generate [name]` or `luqu generate --check [name]`
- **THEN** the optional name selects a source binding; `luqu test` accepts no project name and may select `--runner=vitest` or `--runner=node:test`

#### Scenario: Select the test files

- **WHEN** the caller runs `luqu test [--runner=...] <file>...`, or calls `testProjects` with `files`
- **THEN** only those files or name filters run (Vitest filters, or `node --test` arguments), and without files every test file runs

### Requirement: Select the resources a test run acquires

`luqu test` SHALL accept `--only=<binding>[,<binding>...]` (and `testProjects` an `only` list) to host only the named resource bindings and the resources they depend on, and SHALL host every resource when it is absent. A test file that needs a resource the host did not acquire SHALL fail with a `LuquError` of code `missing_resource` that names the resource. An unknown name SHALL be rejected before any resource is acquired.

#### Scenario: Host a subset

- **WHEN** the caller runs `luqu test --only=api` and `api` depends on `db` while `cache` is unrelated
- **THEN** `api` and `db` are acquired, `cache` is not started, and all are released when the run ends

#### Scenario: A test needs a resource that was not selected

- **WHEN** a test needs `cache` and the run was started with `--only=api`
- **THEN** the test fails with a `missing_resource` error naming `cache`

#### Scenario: Reject an unknown name

- **WHEN** the caller runs `luqu test --only=missing`
- **THEN** it fails with an `unknown_binding` error before acquiring any resource

#### Scenario: Default selection

- **WHEN** the caller runs `luqu test` without `--only`
- **THEN** every declared resource is acquired, as before
