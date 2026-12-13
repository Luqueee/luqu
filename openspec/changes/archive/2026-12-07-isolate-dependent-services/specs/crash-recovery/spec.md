## ADDED Requirements

### Requirement: Stop owned service groups when the owner process disappears

On POSIX, the process group of a Tinfra-managed service SHALL be terminated if the process that owns the service dies without releasing it. Service descendants that move themselves outside the group are not owned by that group. Ordinary release SHALL still try SIGTERM before SIGKILL.

#### Scenario: An isolated test worker is killed

- **WHEN** a managed test worker is killed with `SIGKILL` after starting dependent services for an isolated database
- **THEN** its service groups terminate, the CLI reports a failed run, and the host removes the remaining database with the session

#### Scenario: A crashed test did not opt into keeping its database

- **WHEN** a worker leaves a private database of a binding without `keep: 'on-failure'`
- **THEN** the host sweeps it on release without reporting its connection URL as a kept database
