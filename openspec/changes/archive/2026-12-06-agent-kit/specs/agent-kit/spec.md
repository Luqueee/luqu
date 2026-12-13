# Specification Delta

## Purpose

Give an AI agent tools to describe a project's environment to Tinfra: the tools read facts and check the result, the agent makes the judgments, and Tinfra generates and verifies the configuration.

## ADDED Requirements

### Requirement: Inspect returns facts, not decisions

`inspect(path)` SHALL read a project's files without running project code and return structured facts: the files found, how each language manifest and Dockerfile declares starting the project, the port-like settings with their defaults and files, the environment variable names the code requires, and the infrastructure it appears to need. It SHALL NOT choose a way to start, a port or a readiness check.

#### Scenario: Facts about a service

- **WHEN** an agent inspects a folder with a Go module, a Makefile and a Dockerfile
- **THEN** the result lists each way to start it, the port settings with defaults and the required variable names, and chooses none of them

#### Scenario: Prefixed variable names

- **WHEN** a configuration struct nests another under an environment prefix
- **THEN** the reported variable names include the prefix

### Requirement: Inspect stays inside the project

`inspect` SHALL bound what it reads in size and depth and SHALL NOT follow a link out of the project root. When it skips something for that reason, the result SHALL say so.

#### Scenario: Reads stay inside the project

- **WHEN** the project contains a symbolic link that points outside it, or a very large file
- **THEN** it is not followed or not read beyond its bound, and the result says so

### Requirement: Inspect classifies and withholds secrets

`inspect` SHALL classify a project as a service, a library, a module loaded by another program, or unknown, with the evidence. It SHALL return variable names but never the values of `.env` files or other secrets, and SHALL return no raw text from project files except short, truncated excerpts marked as untrusted.

#### Scenario: A library

- **WHEN** an agent inspects a package that exports code and has no start command
- **THEN** it is classified as a library with the evidence

#### Scenario: A file with secrets

- **WHEN** a project has a `.env` with values
- **THEN** the result lists the variable names only

### Requirement: A manifest is data that is checked before it is rendered

A manifest SHALL describe bindings as data: services, containers, databases and what each needs from the others. Before anything is rendered, validation SHALL reject duplicate or unsafe names, dependency cycles, a reference to an output the target does not have, a binding that needs a resource isolated more narrowly than its own scope, unsupported database engines, absolute paths, and paths that leave the project root. Each rejection SHALL say what to change.

#### Scenario: A cycle

- **WHEN** two bindings need each other
- **THEN** validation fails naming both and the cycle

#### Scenario: A session service on a per-test database

- **WHEN** a service needs a database isolated per test
- **THEN** validation fails and says to isolate per session or to start the service per test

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
