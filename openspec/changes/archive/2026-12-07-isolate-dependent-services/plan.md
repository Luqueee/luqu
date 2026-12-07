# Isolate dependent services

Extend the existing isolation option without introducing a second API. The host still acquires shared infrastructure and prepares database templates. Acquire dependent services only after a suite or test forks its database, and release them in reverse ownership order. Keep explicit host selection and unsupported borrowed resources unchanged.

## Implementation

- [x] Plan local scope placement before provisioning and remove obsolete manifest rejection.
- [x] Open and release the dependent subgraph in managed, direct and on-demand scopes. Preserve host selection, typed outputs and cleanup on startup failure.
- [x] Exercise suite and test scope behavior and Go checkout against real PostgreSQL. Verify the affected suites and repository checks.
- [x] Reproduce `SIGKILL` during the Go test, terminate its owned service groups, and verify PostgreSQL cleanup without reporting an unrequested kept database.
