## ADDED Requirements

### Requirement: Opt in to an OCI workspace HTTP resource

Proposed: A Luqu session SHALL accept an opt-in owned resource backed by a local Nestlet host. The resource SHALL select a configured OCI layout by ID, run explicit argv, and expose its HTTP URL as a typed binding output. An unavailable host SHALL fail without falling back to Docker or a local process. ADR 0012 session scopes and ADR 0013 Compose execution are unchanged.

#### Scenario: Reuse the same HTTP test with another provider

- **WHEN** a session binds the HTTP service to a valid Nestlet workspace instead of a local process
- **THEN** dependent resources and tests use the same URL binding and HTTP client contract without access to Nestlet handles

#### Scenario: Do not start infrastructure during planning

- **WHEN** Luqu loads or plans a project that declares the resource but does not acquire it
- **THEN** no Nestlet process, socket or workspace is created

### Requirement: Wait for application readiness separately from the workspace

Proposed: The provider SHALL renew the workspace lease during preparation, readiness and execution. It SHALL publish only the declared HTTP output on the returned loopback port after a bounded HTTP readiness check succeeds. A terminal workspace failure or lost observation SHALL fail the resource and invoke session cleanup.

#### Scenario: Guest acknowledges before the app listens

- **WHEN** Nestlet reports a running workspace before the HTTP readiness probe succeeds
- **THEN** the session keeps the lease live without making the URL available to dependents or test workers

#### Scenario: The ready workspace exits

- **WHEN** the service exits or its control status can no longer be established within the observation deadline
- **THEN** the provider fails the lease, the session releases owned resources, and no unknown exit is reported as a confirmed status

### Requirement: Release an owned workspace after an uncertain acquisition

Proposed: Before Start the provider SHALL assign an ID and retain it until cleanup finishes. Cancellation or an uncertain Start result SHALL trigger Release for that ID using a separate deadline. Cleanup SHALL succeed only after confirmed release; an unresolved outcome SHALL stay visible alongside the triggering failure, without destroying the host underneath uncertain workspaces.

#### Scenario: Start acknowledgment is lost

- **WHEN** the Start call times out or is cancelled before Luqu learns whether Nestlet accepted it
- **THEN** the provider sends Release for the original ID, prevents a duplicate acquisition, and reports any unconfirmed cleanup separately

#### Scenario: Parallel sessions are independent

- **WHEN** two sessions start the same image and stop only the first
- **THEN** the sessions use distinct owned workspace resources and loopback endpoints, and the second remains usable after the first releases its workspace
