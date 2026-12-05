# Specification Delta

## Purpose

Describe how Luqu cleans up what a run that was killed left behind. This capability is proposed; none of it is implemented yet.

## ADDED Requirements

### Requirement: Containers record who owns them

Every container a session starts SHALL carry the label `luqu.owner` with the host, the process id and the start time of the process that owns the session, next to `luqu.session` and `luqu.resource`. This describes a proposed change, not implemented behavior.

#### Scenario: A session starts a container

- **WHEN** a session starts a container
- **THEN** the container has a `luqu.owner` label naming this host, this process and its start time

### Requirement: Leftovers are removed at the next session start

Before it acquires anything, a session whose container platform can list containers SHALL remove the containers whose `luqu.owner` names this host and a process that no longer exists or whose start time differs. It SHALL NOT remove a container whose owner is alive, is on another host, cannot be determined, or that has no `luqu.owner` label. A failure of this sweep SHALL NOT fail the session.

#### Scenario: A run was killed

- **WHEN** a run is killed with `kill -9` while it holds a container, and another run starts afterwards
- **THEN** the second run removes the first run's container before it starts its own

#### Scenario: Another run is in progress

- **WHEN** a session starts while another live run holds containers
- **THEN** the containers of the live run are not removed

#### Scenario: A reused process id

- **WHEN** the pid in a `luqu.owner` label now belongs to a different process
- **THEN** the container is removed, because the start time differs

#### Scenario: The sweep cannot run

- **WHEN** listing the containers fails or the platform cannot list
- **THEN** the session starts normally

### Requirement: The sweep is available as a command

`luqu clean` SHALL run the same sweep and report how many containers it removed.

#### Scenario: Leftovers exist

- **WHEN** a developer runs `luqu clean` after a killed run
- **THEN** the leftover containers are removed and their number is reported

#### Scenario: Nothing is left

- **WHEN** a developer runs `luqu clean` with no leftovers
- **THEN** it reports that there was nothing to remove
