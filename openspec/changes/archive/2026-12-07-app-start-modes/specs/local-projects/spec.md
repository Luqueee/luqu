# Specification Delta

## Purpose

Let a project start its application in any language without editing the server to print a marker: Tinfra chooses the port and hands it over the way that server expects.

## MODIFIED Requirements

### Requirement: Wait for local services

The runtime SHALL start direct child commands in their own process group and learn the loopback URL either from a `TINFRA_READY http://127.0.0.1:<port>` announcement or, when any element of `command` or any string value of `env` contains the placeholder `{port}`, from a free loopback port the runtime chose and substituted for every `{port}`. It SHALL require the configured HTTP readiness check to succeed before starting dependents.

#### Scenario: Wait for readiness

- **WHEN** a process announces its loopback URL but its configured HTTP check has not succeeded
- **THEN** dependents do not start yet

#### Scenario: A port handed over as an argument

- **WHEN** a service declares `command: ['uvicorn', 'app:app', '--port', '{port}']`
- **THEN** the process starts with a free loopback port in place of `{port}`, no announcement is needed and the `url` output is `http://127.0.0.1:<that port>` once the readiness check succeeds

#### Scenario: A port handed over in the environment

- **WHEN** a service declares `env: { PORT: '{port}' }`
- **THEN** the process receives that port in `PORT` and the `url` output is built from it

#### Scenario: Release a process

- **WHEN** a scoped environment is released
- **THEN** the runtime stops the child and the processes in its group, whatever language they run; it does not claim ownership of processes that left the group or recovery after host failure

#### Scenario: A descendant keeps the output open

- **WHEN** a service is released while a process it started still holds its output open
- **THEN** the release stops the group and closes the output, so the descendant cannot keep the Tinfra process from exiting

#### Scenario: A launcher starts the real server

- **WHEN** the command is a launcher such as `npm run start`, `make run` or `./gradlew bootRun` that starts the server as a child
- **THEN** releasing the service stops the server too

#### Scenario: Run a direct process

- **WHEN** a service process is configured
- **THEN** its command is an executable and argument array, its working directory is resolved against the project root, and service environment references are resolved per run

## ADDED Requirements

### Requirement: Run a service without a port

A service SHALL accept `ready: { type: 'started' }` for a process that never listens, such as a background worker. It SHALL be ready once its process has stayed alive for the settling time (default 1 second), SHALL have no `url` output, and SHALL fail with its exit status if the process exits first.

#### Scenario: A worker stays up

- **WHEN** a background worker declares `ready: { type: 'started' }` and keeps running
- **THEN** it is ready after the settling time and dependents may start

#### Scenario: A worker exits early

- **WHEN** the process exits before the settling time has passed
- **THEN** the service fails naming its exit status
