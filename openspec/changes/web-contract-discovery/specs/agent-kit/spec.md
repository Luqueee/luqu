# Specification Delta

## ADDED Requirements

### Requirement: Report package-manager and frontend start evidence

Inspection SHALL report supported package-manager declarations and lockfile evidence, candidate frontend start scripts and evidence of fixed ports without running project code or choosing a script. Conflicting or insufficient manager evidence SHALL be reported instead of silently selecting one. A selected adapter MAY produce an explicit start plan with executable arguments and its port strategy; inspection itself SHALL NOT execute it.

#### Scenario: Ambiguous package manager

- **WHEN** a project has conflicting package-manager or lockfile evidence
- **THEN** inspection reports the candidates and conflict without choosing or running a command

#### Scenario: A fixed port is detected

- **WHEN** the selected frontend script fixes a port that prevents parallel allocation
- **THEN** its evidence and limitation are reported before the start plan is used

#### Scenario: No execution consent

- **WHEN** a frontend start plan is proposed but execution is not authorized under the existing probe policy
- **THEN** no process starts and the exact planned command is reported
