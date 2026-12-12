# workspace-runtimes Specification

## Purpose

Run an HTTP service in the workspaces of a pluggable runtime through `@luqu/workspaces`, with a shared per-session connection, readiness before the URL is published, a conformance suite for new runtimes and a bundled Nestlet runtime. Evidence: `packages/workspaces/README.md`, `packages/workspaces/test/` and `examples/oci-workspace-http/`.

## Requirements

### Requirement: Host HTTP services in the workspaces of a runtime

`@luqu/workspaces` SHALL expose a runtime port and `workspaces(runtime)`, whose factory declares an owned resource that runs one HTTP service in a workspace and exposes its `url` output. The runtime SHALL be passed as a value, so a runtime outside this repository can be added without changing Luqu. The public API SHALL be Promise-based and SHALL NOT expose Effect types.

#### Scenario: Reuse the same binding with another runtime

- **WHEN** a project binds a service to `workspaces(runtime)(spec)` for two different runtimes
- **THEN** dependents and tests use the same `url` binding and client contract without access to runtime handles

#### Scenario: Do not start infrastructure during planning

- **WHEN** Luqu loads or plans a project but does not acquire the resource
- **THEN** no connection or workspace is opened

### Requirement: Share one connection per session and release it last

Luqu SHALL open one runtime connection per session when its first workspace is acquired, share it between that session's workspaces, and close it after the last workspace is released. Different sessions SHALL NOT share a connection. When acquisition, release or close fails, Luqu SHALL attempt the remaining cleanup and SHALL report every failure.

#### Scenario: Parallel sessions are independent

- **WHEN** two sessions start the same specification and release only the first
- **THEN** each has its own connection and endpoint, and the second remains usable

#### Scenario: Cleanup fails after a primary failure

- **WHEN** acquisition fails and closing the connection also fails
- **THEN** the thrown error carries both failures

### Requirement: Publish the URL only after the application answers

A workspace SHALL publish `url` only after the runtime's loopback endpoint answers the configured readiness path with a 2xx status, without following redirects, within the configured timeout. A workspace failure, cancellation or invalid endpoint SHALL fail the resource without publishing `url`.

#### Scenario: Application is not listening yet

- **WHEN** the runtime reports an endpoint before the readiness path answers 2xx
- **THEN** `url` stays empty and dependents wait

#### Scenario: The workspace exits while waiting

- **WHEN** the workspace fails before the readiness path answers
- **THEN** the resource fails with that failure and the session releases it

### Requirement: Accept a runtime through a conformance suite

Luqu SHALL export `runWorkspaceRuntimeConformance`. A runtime SHALL be accepted when it passes: a loopback endpoint and confirmed release, distinct endpoints for concurrent workspaces, rejection of a cancelled acquisition, and idempotent connection close.

#### Scenario: A runtime violates the port

- **WHEN** concurrent workspaces of one connection report the same endpoint
- **THEN** the suite reports a failing check

### Requirement: Provide a Nestlet runtime

`@luqu/workspaces` SHALL export `nestlet(source)`, a runtime that delegates host ownership, protocol and lease lifecycle to `@nestlet/client`. The client SHALL be an optional peer loaded only when a workspace starts; a missing client SHALL fail with an actionable message. The runtime SHALL NOT fall back to Docker or a local process.

#### Scenario: Client is not installed

- **WHEN** a Nestlet workspace is acquired without `@nestlet/client`
- **THEN** acquisition fails naming the missing optional dependency

#### Scenario: Describe the host with a JSON file

- **WHEN** `nestlet` receives the path of a JSON file with the host's `executable`, `assets` and `images`
- **THEN** the file is read when the first workspace starts, not when the project loads, and a file that is not a host description fails with its path
