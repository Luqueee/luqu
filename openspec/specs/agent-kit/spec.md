# agent-kit Specification

## Purpose

Give an AI agent tools to describe a project's environment to Tinfra: the tools read facts and check the result, the agent makes the judgments, and Tinfra generates and verifies the configuration.

## Requirements

### Requirement: Inspect returns facts, not decisions

`inspect(path)` SHALL read a project's files without running project code and return structured facts: the files found, how each language manifest and Dockerfile declares starting the project, the port-like settings with their defaults and files, the environment variable names the code requires, and the infrastructure it appears to need. It SHALL NOT choose a way to start, a port or a readiness check.

#### Scenario: Facts about a service

- **WHEN** an agent inspects a folder with a Go module, a Makefile and a Dockerfile
- **THEN** the result lists each way to start it, the port settings with defaults and the required variable names, and chooses none of them

#### Scenario: Prefixed variable names

- **WHEN** a configuration struct nests another under an environment prefix
- **THEN** the reported variable names include the prefix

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

### Requirement: Inspect classifies and withholds secrets

`inspect` SHALL classify a project as a service, a library, a module loaded by another program, or unknown, with the evidence. It SHALL return variable names but never the values of `.env` files or other secrets, and SHALL return no raw text from project files except short, truncated excerpts marked as untrusted.

#### Scenario: A library

- **WHEN** an agent inspects a package that exports code and has no start command
- **THEN** it is classified as a library with the evidence

#### Scenario: A file with secrets

- **WHEN** a project has a `.env` with values
- **THEN** the result lists the variable names only

### Requirement: A manifest is data that is checked before it is rendered

A manifest SHALL describe bindings as data: services, containers, databases and what each needs from the others. Before anything is rendered, validation SHALL reject duplicate or unsafe names, dependency cycles, a reference to an output the target does not have, unsupported database engines, absolute paths and paths that leave the project root. Each rejection SHALL say what to change.

#### Scenario: A cycle

- **WHEN** two bindings need each other
- **THEN** validation fails naming both and the cycle

#### Scenario: A session service on a per-test database

- **WHEN** a service needs a database isolated per test
- **THEN** validation accepts the dependency so Tinfra can start the service in the test scope

#### Scenario: An unsupported engine

- **WHEN** a manifest asks for a database engine Tinfra has no resource for
- **THEN** validation says so and suggests the generic container resource

### Requirement: Writing renders a deterministic configuration

`write` SHALL render a manifest to `tinfra.config.ts` with the same output for the same manifest, ordered so every binding comes after what it needs, with strings escaped. It SHALL render environment values taken from the process environment as reads of that variable and SHALL NOT write a secret value. It SHALL write atomically and SHALL refuse when the file changed after it was read. When the file exists it SHALL add to its chain or print what to add, never regenerate it.

#### Scenario: Same manifest, same file

- **WHEN** the same manifest is rendered twice
- **THEN** the output is identical

#### Scenario: A secret

- **WHEN** a manifest references an API token
- **THEN** the configuration reads it from the environment and the token is not in the file

#### Scenario: The file changed meanwhile

- **WHEN** `tinfra.config.ts` is modified between reading and writing
- **THEN** nothing is written and the agent is told

### Requirement: Probing runs the project for real, with consent

`probe` SHALL start the bindings it is given in a real session and report whether each became ready. Before it starts anything it SHALL show the exact commands and images and SHALL require confirmation, or that every command is in an allow list the caller gave; without either it SHALL refuse. It SHALL have a hard deadline and SHALL release everything when it ends, including when the calling process is interrupted.

#### Scenario: Not confirmed

- **WHEN** a probe runs without confirmation or an allow list
- **THEN** it starts nothing and says what it would have run

#### Scenario: The deadline

- **WHEN** a probe passes its deadline
- **THEN** it stops what it started, releases it and reports a timeout

### Requirement: A failed probe says what to change

When a binding does not become ready, `probe` SHALL report the cause in terms an agent can act on: the required variables the program reported missing, a port open on another address than the one probed, no listener after the wait with the end of the program's output and a hint to check its dependencies, or the exit status. Output SHALL be truncated to its end and SHALL have secret values redacted.

#### Scenario: Missing variables

- **WHEN** the program exits listing required variables that are not set
- **THEN** the report lists those names

#### Scenario: Nothing listens

- **WHEN** a started program opens no port within the wait
- **THEN** the report gives the end of its output and says its dependencies may not be reachable

#### Scenario: Another address

- **WHEN** the port is open on `::1` but not on `127.0.0.1`
- **THEN** the report says so

### Requirement: Errors are structured

Every tool SHALL fail with a code, a message and a hint, and SHALL NOT expose a stack trace as its message.

#### Scenario: A rejected manifest

- **WHEN** validation rejects a manifest
- **THEN** each problem has a code, what is wrong and what to change

### Requirement: A workspace configuration composes project configurations

A configuration at the root of a workspace SHALL be able to include the configuration of each project, with every binding name prefixed by the project's name, so that two projects can each have an `api`. A name that clashes after prefixing SHALL be an error naming both.

#### Scenario: Two projects with the same binding name

- **WHEN** two projects each define `api`
- **THEN** the workspace configuration has `billing-api` and `web-api`

#### Scenario: A project runs alone

- **WHEN** one project's configuration is used on its own
- **THEN** it works without the workspace configuration

### Requirement: Report package-manager and frontend start evidence

Inspection SHALL report supported package-manager declarations and lockfile evidence, candidate frontend start scripts and evidence of fixed ports without running project code or choosing a script. Conflicting or insufficient manager evidence SHALL be reported instead of silently selecting one. A selected adapter MAY produce an explicit fixed-port start plan with executable arguments; inspection itself SHALL NOT execute it.

#### Scenario: Ambiguous package manager

- **WHEN** a project has conflicting package-manager or lockfile evidence
- **THEN** inspection reports the candidates and conflict without choosing or running a command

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
