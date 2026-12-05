# Specification Delta

## Purpose

Let a project start its application the way the project already does, without a second command to maintain and without editing the server to print a marker.

## MODIFIED Requirements

### Requirement: Wait for local services

The runtime SHALL start direct child commands in their own process group and learn the loopback URL either from a `LUQU_READY http://127.0.0.1:<port>` announcement or, when the service declares `port: { env: '<NAME>' }`, from a free loopback port the runtime chose and passed in that environment variable. It SHALL require the configured HTTP readiness check to succeed before starting dependents.

#### Scenario: Wait for readiness

- **WHEN** a process announces its loopback URL but its configured HTTP check has not succeeded
- **THEN** dependents do not start yet

#### Scenario: A port passed in the environment

- **WHEN** a service declares `port: { env: 'PORT' }`
- **THEN** the process receives `PORT=<free loopback port>`, no announcement is needed and the `url` output is `http://127.0.0.1:<that port>` once the readiness check succeeds

#### Scenario: Release a process

- **WHEN** a scoped environment is released
- **THEN** the runtime stops the child and the processes in its group; it does not claim ownership of processes that left the group or recovery after host failure

#### Scenario: Run a direct process

- **WHEN** a service process is configured with `command`
- **THEN** its command is an executable and argument array, its working directory is resolved against the project root, and service environment references are resolved per run

## ADDED Requirements

### Requirement: Start a package script

A service SHALL accept `script: '<name>'` instead of `command`. The runtime SHALL read the `package.json` in the service's working directory and run `<package manager> run <name>` there, choosing the package manager from the `packageManager` field, else from the lockfile (`bun.lock`/`bun.lockb`, `pnpm-lock.yaml`, `yarn.lock`), else `npm`. A service with `script` SHALL receive its port through `PORT` unless it declares another `port`. A service SHALL declare exactly one of `command` and `script`.

#### Scenario: Run a script

- **WHEN** a service declares `script: 'start'` and `package.json` defines `scripts.start`
- **THEN** the runtime runs that script with the project's package manager and the service becomes ready once its HTTP check succeeds on the port it was given

#### Scenario: The script does not exist

- **WHEN** the declared script is not in `package.json`, or there is no `package.json`
- **THEN** the service fails before starting anything, naming the script and the scripts that exist

#### Scenario: The script starts a child

- **WHEN** a script launches another process, as `npm run` launches `node`
- **THEN** releasing the service stops that process too
