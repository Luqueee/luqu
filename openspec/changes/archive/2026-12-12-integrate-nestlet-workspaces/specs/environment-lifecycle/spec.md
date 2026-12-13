## ADDED Requirements

### Requirement: Opt in to an OCI workspace HTTP resource

Proposed: Tinfra SHALL expose an opt-in owned resource backed by Nestlet's TypeScript client. It SHALL run explicit argv in a configured OCI layout selected by ID and expose a typed HTTP URL. Tinfra SHALL delegate host ownership, protocol and lease lifecycle to the library, without invoking the CLI or falling back to Docker or a local process. ADR 0012 session scopes and ADR 0013 Compose execution are unchanged.

#### Scenario: Reuse the same HTTP test with another provider

- **WHEN** a session binds the HTTP service to a valid Nestlet workspace instead of a local process
- **THEN** dependents and tests use the same URL binding and HTTP client contract without access to Nestlet handles

#### Scenario: Do not start infrastructure during planning

- **WHEN** Tinfra loads or plans a project but does not acquire the resource
- **THEN** no Nestlet process, socket or workspace is created

### Requirement: Wait for application readiness separately from the workspace

Proposed: The provider SHALL use a managed client lease that renews during preparation, readiness and execution. It SHALL publish only the HTTP URL after a bounded probe on the loopback endpoint succeeds. A terminal workspace failure or lost observation SHALL fail the resource and invoke session cleanup.

#### Scenario: Guest acknowledges before the app listens

- **WHEN** Nestlet reports a running workspace before the HTTP readiness probe succeeds
- **THEN** the session keeps the lease live without making the URL available to dependents or test workers

#### Scenario: The ready workspace exits

- **WHEN** the service exits or its control status can no longer be established within the observation deadline
- **THEN** the provider fails the lease, the session releases owned resources, and no unknown exit is reported as a confirmed status

### Requirement: Preserve owned workspace cleanup on uncertain acquisition

Proposed: The provider SHALL propagate cancellation into the Nestlet client, which releases the original workspace ID using a separate deadline if Start may have been accepted. Cleanup SHALL succeed only after confirmed release; an unresolved outcome SHALL stay visible alongside the triggering failure, without destroying the host underneath uncertain workspaces.

#### Scenario: Start acknowledgment is lost

- **WHEN** Start times out or is cancelled before Tinfra learns whether Nestlet accepted it
- **THEN** the client releases the original ID without a duplicate acquisition and Tinfra preserves any unconfirmed cleanup separately

#### Scenario: Parallel sessions are independent

- **WHEN** two sessions start the same image and stop only the first
- **THEN** the sessions use distinct owned workspace resources and loopback endpoints, and the second remains usable after the first releases its workspace
