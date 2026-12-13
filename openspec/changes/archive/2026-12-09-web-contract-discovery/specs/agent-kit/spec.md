# Specification Delta

## ADDED Requirements

### Requirement: Report package-manager and frontend start evidence

Inspection SHALL report supported package-manager declarations and lockfile evidence, candidate frontend start scripts and evidence of fixed ports without running project code or choosing a script. Conflicting or insufficient manager evidence SHALL be reported instead of silently selecting one. A selected adapter MAY produce an explicit fixed-port start plan with executable arguments; inspection itself SHALL NOT execute it.

#### Scenario: Ambiguous package manager

- **WHEN** a project has conflicting package-manager or lockfile evidence
- **THEN** inspection reports the candidates and conflict without choosing or running a command

### Requirement: Manage fixed-port frontend startup

An authorized Tinfra session SHALL start and stop its application, reject a port detected as occupied before startup, and SHALL NOT deliberately reuse an existing server. A port check before startup cannot eliminate the race in which another process binds the port afterwards; this limitation SHALL be reported.

#### Scenario: A fixed port is occupied

- **WHEN** an authorized start targets a fixed port already in use at the pre-start check
- **THEN** Tinfra reports the conflict and does not start the application or reuse the existing server

#### Scenario: A fixed port is available

- **WHEN** the fixed port is available at the pre-start check and execution is authorized
- **THEN** Tinfra starts the selected application on that port and stops its owned process afterwards

#### Scenario: No execution consent

- **WHEN** a frontend start plan is proposed but execution is not authorized under the existing probe policy
- **THEN** no process starts and the exact planned command is reported
