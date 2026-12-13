## Purpose

Describe the implemented container engines, resource definitions and Compose integration. Evidence: `packages/containers/README.md`, `packages/adapters/compose/README.md`, `packages/containers/test/` and `packages/adapters/compose/test/`.

## Requirements

### Requirement: Choose a container engine

Container resources SHALL run through a container runtime port with Docker CLI, Docker Engine API and Testcontainers implementations. Optional engine peers SHALL be loaded when needed rather than on package import.

#### Scenario: Select Docker API

- **WHEN** a project selects `docker({ via: 'api' })`
- **THEN** operations use the Docker Engine API and load the optional `dockerode` peer on first use

### Requirement: Define container resources

The container package SHALL provide Postgres, MySQL and Redis resource definitions with technology-specific defaults and common overrides. An unspecified host port SHALL be chosen freely; an explicitly pinned host port may collide across sessions. A relational resource SHALL offer introspection, a typed client and per-test isolation through the driver of `@tinfra/databases` that matches its technology, and SHALL connect as an account that may create databases, because isolation needs it.

#### Scenario: Override a resource default

- **WHEN** a caller supplies an image, port, environment or readiness override
- **THEN** the resource uses that supplied option instead of its corresponding default

#### Scenario: Isolate a MySQL resource

- **WHEN** a test binds `mysql()` with `isolate: 'test'` and a migration command
- **THEN** the command runs once on a template, each test gets its own migrated database, and none is left once the session ends

#### Scenario: Wait for MySQL over TCP

- **WHEN** the MySQL container is still in its initialization phase, where its temporary server listens only on a socket
- **THEN** the resource is not ready until the server answers over TCP

### Requirement: Analyze Compose statically

Compose import SHALL parse and merge supported files and inline fragments, including `!override` and `!reset`, and interpolate using the importer's environment and the project `.env` without starting services.

#### Scenario: Encounter an unsupported Compose key

- **WHEN** a service uses a key outside the supported Compose subset
- **THEN** analysis reports a diagnostic identifying the service and key

### Requirement: Execute and type Compose infrastructure

Compose execution SHALL use real `docker compose` with a session-specific project, `up --wait` and `down -v` on release. Published host ports SHALL be random even when the file pins one.

#### Scenario: Generate Compose types

- **WHEN** `tinfra compose <name>` renders an infrastructure definition
- **THEN** it writes `.tinfra/<name>/infra.ts` with service outputs, including host and published port outputs where applicable

#### Scenario: Release a Compose session

- **WHEN** the session releases its Compose stack
- **THEN** Tinfra invokes `docker compose down -v` for that session's project

### Requirement: Bound Compose analysis and interpolation

Static analysis SHALL read `.env` beside the first input file, or from the working directory when no file is supplied, with explicitly supplied variables taking precedence. It SHALL interpolate each input before merging and report unresolved supported variable expressions. The supported interpolation forms are `${NAME}`, `${NAME:-default}`, `${NAME:?message}` and `$$`; this is not a claim of full Compose interpolation compatibility.

#### Scenario: Resolve an explicit override

- **WHEN** both the project `.env` and importer options define the same variable
- **THEN** static interpolation uses the importer option

#### Scenario: Reject unsafe or unsupported topology

- **WHEN** a service uses an unsupported key such as `privileged`, `network_mode` or host volumes, or lacks a nonempty image
- **THEN** analysis reports a diagnostic rather than accepting that service

#### Scenario: Validate published ports and hints

- **WHEN** ports are declared
- **THEN** analysis accepts valid TCP container ports and exposes the first as `port` and each as `port<container>`; `x-tinfra` accepts string `schema` and `source` hints

### Requirement: Isolate Compose stack lifetimes

Compose service bindings in one session SHALL share a stack, and release SHALL stop it when the last shared service lease is released. The generated Compose type file SHALL describe the analyzed service names and outputs; check mode SHALL report drift without rewriting that file.

#### Scenario: Multiple bindings share a stack

- **WHEN** two Compose services are acquired in the same session and one is released
- **THEN** the stack remains until the final lease is released

#### Scenario: A Compose command fails

- **WHEN** a Docker Compose command exits unsuccessfully
- **THEN** its diagnostic retains bounded stderr with configured environment values redacted

The generated override labels services with `tinfra.session`, but the stack cleanup invokes `down` by session project without independently verifying the label; label-verified cleanup is not established by this implementation.

Evidence: [ADR 0011](../../../docs/decisions/0011-container-adapters.md), [ADR 0013](../../../docs/decisions/0013-infrastructure-importers-and-database-types.md), [Compose reader](../../../packages/adapters/compose/src/source/read.ts), [topology validation](../../../packages/adapters/compose/src/topology/validate.ts), [stack lifetime](../../../packages/adapters/compose/src/stack/lifetime.ts) and [tests](../../../packages/adapters/compose/test/). Static merge covers a documented subset and may diverge from Docker Compose outside it. Docker access is privileged; static validation is not a sandbox.

### Requirement: Wait for readiness with a probe

A container resource SHALL declare readiness as a probe: `tcp` (the published port accepts a connection), `exec` (a command run in the container exits successfully) or `http` (a request to a path answers as expected), each with an optional `timeoutMs` that defaults to 30 seconds. A resource SHALL NOT be handed to a test before its probe succeeds. This describes implemented behavior.

#### Scenario: Wait with an exec probe

- **WHEN** a resource declares an `exec` probe such as `pg_isready`
- **THEN** the environment retries the command until it succeeds or the deadline passes, and fails with a `timeout` error in the second case

#### Scenario: Default probe

- **WHEN** a container resource declares no readiness
- **THEN** it is ready when its published port accepts a TCP connection

### Requirement: Control image pulls

A container resource SHALL accept `pull: 'missing' | 'always' | 'never'`, defaulting to `missing`. `missing` pulls only an absent image, `always` pulls before every run and `never` fails when the image is absent. This describes implemented behavior.

#### Scenario: Never pull an absent image

- **WHEN** a resource declares `pull: 'never'` and the image is not present locally
- **THEN** starting fails naming the image, without a pull attempt

### Requirement: Describe the same services in Compose and in code

A service described in a Compose file and the same service described with `container()` SHALL yield the same image, published container ports and literal environment, and the same resource ownership. Ordering and waiting (`depends_on`, `healthcheck`, `command`) belong to Compose (`up --wait`) and are not compared. This describes implemented behavior (ADR 0013, point 8).

#### Scenario: Compare a Compose service with its code form

- **WHEN** a Compose file declares a service with an image, a published port and an environment variable, and a `container()` declares the same
- **THEN** both describe the same image, port and environment, and both resources are owned

#### Scenario: Share the host and port outputs

- **WHEN** a Compose service publishes a port and the code form does the same
- **THEN** both resources expose `host` and `port` (Compose also exposes `port<N>`, code also exposes `address`)

### Requirement: Build an image from a Dockerfile

A container resource SHALL accept `build: { context, dockerfile?, target?, args? }` instead of `image`; it SHALL declare exactly one of the two. Each Docker engine SHALL build the image before the first run of the session, honor the context's `.dockerignore`, and run the container from the image it built. The same options SHALL give the same image reference, so Docker's layer cache applies across sessions. A failed build SHALL fail the resource with the build output's last lines.

#### Scenario: Run a project image

- **WHEN** a resource declares `build: { context: '.' }` and the Dockerfile builds
- **THEN** a container from that image runs with the declared port, readiness and environment, as with `image`

#### Scenario: The build fails

- **WHEN** the Dockerfile has an error
- **THEN** the resource fails, the message includes the end of the build output and no container is started

#### Scenario: A second session

- **WHEN** a second session builds the same options and nothing changed
- **THEN** the build reuses Docker's cache and finishes without rebuilding layers

### Requirement: A container resource can carry a typed client

A container resource that exposes a `url` output SHALL accept `source`, `openapi` and `contract` in its binding as a service does, so `tinfra generate` discovers its contract and a test receives a typed `client`.

#### Scenario: Contract on a container

- **WHEN** a container resource exposes `url` and is bound with a contract
- **THEN** a test that needs it receives `{ url, client }` with the client typed by the contract

### Requirement: Report progress while resources start

A session SHALL accept a progress callback, and a provider SHALL be able to report what it is doing with lines of text, some marked as output of a step. A container resource built from a Dockerfile SHALL report that the build starts, each line the builder prints, and when it finishes with its duration; the three Docker engines SHALL deliver the builder's lines as they arrive. The `tinfra test` command SHALL print the steps and print the builder's lines only with `--verbose`.

#### Scenario: A build in a session

- **WHEN** a session starts a container resource that builds an image
- **THEN** the callback receives a step "Building …", the builder's lines marked as details, and a step "Built … in N s"

#### Scenario: Without a callback

- **WHEN** a session has no progress callback
- **THEN** resources start as before and nothing is printed

### Requirement: Migrate a database server on start

A relational resource that declares `migrate` SHALL run it with `DATABASE_URL`, its parts (`DATABASE_HOST`, `_PORT`, `_USER`, `_PASSWORD`, `_NAME`) and, for PostgreSQL, the libpq variables. With `migrateOn: 'start'` it SHALL also run it on the server once it is ready, and fail the resource, removing the container, if it exits non-zero.

#### Scenario: Migrate when ready

- **WHEN** a resource has `migrate` and `migrateOn: 'start'`
- **THEN** the command runs after the readiness probe and before any dependent starts

#### Scenario: Start requires a command

- **WHEN** `migrateOn: 'start'` is set without `migrate`
- **THEN** the resource is rejected when it is declared
