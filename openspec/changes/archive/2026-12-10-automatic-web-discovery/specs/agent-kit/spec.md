## MODIFIED Requirements

### Requirement: Inspect stays inside the project

`inspect` SHALL bound what it reads in size and depth and SHALL NOT follow a link out of the project root. When it skips something for that reason, the result SHALL say so. It MAY read an explicitly requested installed package manifest through a general bounded capability without walking dependency directories; the same file-count, depth, byte and project-root limits apply. Missing, truncated, inaccessible or escaping manifests do not prove an installed version.

#### Scenario: Reads stay inside the project

- **WHEN** the project contains a symbolic link that points outside it, or a very large file
- **THEN** it is not followed or not read beyond its bound, and the result says so

#### Scenario: Inspect an installed package manifest

- **WHEN** discovery explicitly requests one installed package's manifest
- **THEN** Kit reads only that manifest within its bounds, without enumerating dependencies or executing the package
- **AND** an in-project package-manager link may be followed, while an escaping link remains unavailable and is reported

#### Scenario: The installed manifest is unavailable or incomplete

- **WHEN** the installed manifest cannot be read completely within the bounds
- **THEN** inspection reports the omission and does not infer a supported installed version from the declaration or lockfile

### Requirement: Manage fixed-port frontend startup

Authorized sessions SHALL start configured frontends on fixed ports and stop only processes they own. They SHALL reject occupied ports without reuse and report the remaining bind race. Preparing configuration SHALL NOT execute the application or run a probe.

#### Scenario: A fixed port is occupied

- **WHEN** an authorized start targets a port occupied at the pre-start check
- **THEN** Tinfra reports the conflict and does not start or reuse the existing server

#### Scenario: A fixed port is available

- **WHEN** the fixed port is available and execution is authorized
- **THEN** Tinfra starts the selected application and stops its owned process afterwards

#### Scenario: No execution consent

- **WHEN** a frontend start plan lacks authorization under the existing probe policy
- **THEN** no process starts and Tinfra reports the exact planned command

#### Scenario: Live discovery owns only its configured application

- **WHEN** the user authorizes observation and Tinfra starts the configured service
- **THEN** Tinfra stops only its process when observation ends, fails or is cancelled

## ADDED Requirements

### Requirement: Prepare web configuration from evidence

Kit SHALL inspect local project and configuration facts without running project code. It may prepare only `tinfra.config.ts` with a web client and service when one supported target, exact command and fixed port are established. Kit SHALL not guess, start the app or browser, probe runtime readiness, generate artifacts, or run tests; generation and tests remain CLI responsibilities.

#### Scenario: Preparation does not generate or test

- **WHEN** Kit prepares web configuration
- **THEN** it changes only `tinfra.config.ts` and does not create generated artifacts, start generation, or run tests

#### Scenario: Web start evidence is unambiguous

- **WHEN** inspection establishes one supported web target, start command and fixed port
- **THEN** Kit reports those facts and may render the service and web client in `tinfra.config.ts`

#### Scenario: Start or port evidence is ambiguous

- **WHEN** multiple commands or ports are candidates, or evidence is insufficient
- **THEN** Kit reports candidates and missing facts without choosing, rendering a guess, or executing a candidate

#### Scenario: Web and other resources coexist

- **WHEN** the project has configured HTTP sources or other service resources
- **THEN** Kit preserves them when preparing web configuration

#### Scenario: Configuration preparation is not a probe

- **WHEN** Kit prepares web configuration
- **THEN** it starts no application or browser, navigates to no page, and claims no runtime readiness
