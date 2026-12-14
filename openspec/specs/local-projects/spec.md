## Purpose

Describe project configuration, generation and execution of local service projects. Evidence: `packages/tinfra/README.md`, `packages/runtime/README.md`, `tests/projects/` and `packages/cli/test/commands/`.

The `tinfra` object is the supported configuration path. Evidence also includes `packages/cli/src/`, `packages/cli/test/commands/generated.test.ts`, `tests/projects/lifecycle/openapi.test.ts`, and ADRs `docs/decisions/0006-http-methods-and-parameters.md` and `0012-tinfra-object.md`. Other infrastructure capabilities are specified separately. ADR 0012's legacy-configuration transition is superseded by its removal in the implementation.

## Requirements

### Requirement: Configure local service projects

A project SHALL use a `tinfra` object to describe named bindings, optional source selections and direct process commands, and SHALL resolve service URL references within each run. Configuration is trusted executable code.

#### Scenario: Resolve a service dependency

- **WHEN** a service environment references another named service
- **THEN** the referenced service starts first and its run-specific URL is supplied to the dependent

#### Scenario: Validate a project

- **WHEN** configuration is not a `tinfra` object, a selected source binding does not exist, or a source-backed binding has an invalid name
- **THEN** loading or generation fails with a diagnostic; evaluating the configuration itself remains trusted code execution

#### Scenario: Register source adapters

- **WHEN** trusted configuration supplies third-party source adapters
- **THEN** each adapter must expose its kind, version, discovery and fingerprint functions, and duplicate kinds, including built-in kinds, are rejected

#### Scenario: Select a source

- **WHEN** a local project selects an Express, Fastify, Fiber, Gin or registered custom source
- **THEN** discovery uses that adapter; an unknown kind or a service with no selected operations fails with a diagnostic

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

### Requirement: Generate and check project clients

`tinfra generate` SHALL prepare configured source-backed binding contracts without starting services. `tinfra generate --check` SHALL regenerate in memory and report missing or stale generated files without writing them, including configured OpenAPI files.

#### Scenario: Check a project in CI

- **WHEN** a project's generated client file is missing or stale
- **THEN** check mode fails and lists the affected files without rewriting them

#### Scenario: Generate a source-backed binding

- **WHEN** a `tinfra` object binding declares a source
- **THEN** generation writes `.tinfra/<name>/contract.ts` and any configured OpenAPI output, and check mode reports either path if missing or stale without writing; discovery caches are separate from generated artifacts

#### Scenario: Protect an OpenAPI output

- **WHEN** a configured OpenAPI output is outside the project, is a symbolic link, or an existing file lacks the generated-by-Tinfra header
- **THEN** generation refuses it rather than overwriting a handwritten or external file; output directories that resolve through symbolic links are rejected on write

#### Scenario: Cache source discovery

- **WHEN** an adapter provides a usable source fingerprint and the source has not changed
- **THEN** generation may reuse its discovery cache; an adapter can disable caching by returning `undefined`

### Requirement: Execute a project

`tinfra test` SHALL host the project's resources once rather than once per worker, pass their outputs to the runner and release the host after execution.

#### Scenario: Use a generated client in a project test

- **WHEN** a source-backed service binding supplies its generated contract and a test requests that binding
- **THEN** the fixture provides a typed HTTP client whose response validation follows the HTTP adapter contract

#### Scenario: Invoke project commands programmatically

- **WHEN** a caller uses `@tinfra/cli`
- **THEN** `generateProjects` and `checkProjects` accept the documented source-binding selection, working directory and cancellation options, and `testProjects` accepts working directory, runner and cancellation options

#### Scenario: Report programmatic generation and drift

- **WHEN** `generateProjects` or `checkProjects` is called
- **THEN** it returns generated paths or stale paths per source binding respectively; `checkProjects` returns drift rather than throwing merely because files are stale

#### Scenario: Report CLI drift

- **WHEN** `tinfra generate --check` finds missing or changed artifacts
- **THEN** the CLI fails with the affected paths and an instruction to run generation; when none are stale it reports the project as up to date

#### Scenario: Run an object-based project

- **WHEN** `tinfra test` loads a `tinfra` object
- **THEN** it hosts the resources once, passes their outputs to the selected runner, defaults to Vitest, supports `--runner=node:test`, and closes the host after execution

#### Scenario: Cancel programmatic execution

- **WHEN** an `AbortSignal` is supplied to a programmatic command
- **THEN** it is propagated to discovery and execution, and aborted source-binding iteration stops rather than starting the next binding

### Requirement: CLI command selection

The CLI SHALL accept `generate`, `test`, `introspect` and `compose` with their supported arguments and reject invalid command forms with usage guidance.

#### Scenario: Reject an unsupported option

- **WHEN** a command receives an unsupported runner, a misplaced `--check`, a misplaced `--only` or an invalid number of names
- **THEN** it fails with usage guidance rather than silently selecting another command

#### Scenario: Ask for help

- **WHEN** `--help` or `-h` appears in any position
- **THEN** the CLI prints the usage on standard output and exits 0 without loading the configuration or starting any resource

#### Scenario: An option that does not exist

- **WHEN** an argument that starts with `-` is neither a known flag nor the value of one
- **THEN** the CLI fails naming it, with the usage, instead of taking it as a file filter or a name

#### Scenario: Select a binding or runner

- **WHEN** the caller runs `tinfra generate [name]` or `tinfra generate --check [name]`
- **THEN** the optional name selects a source binding; `tinfra test` accepts no project name and may select `--runner=vitest` or `--runner=node:test`

#### Scenario: Select the test files

- **WHEN** the caller runs `tinfra test [--runner=...] <file>...`, or calls `testProjects` with `files`
- **THEN** only those files or name filters run (Vitest filters, or `node --test` arguments), and without files every test file runs

### Requirement: Select the resources a test run acquires

`tinfra test` SHALL accept `--only=<binding>[,<binding>...]` (and `testProjects` an `only` list). By default it SHALL host every resource. With `testing({ inferNeeds: true })` it SHALL host only the inferred bindings and their dependencies, unless overridden by `--only`. An unknown name SHALL be rejected before acquiring resources. If a test needs a resource the host did not acquire, it SHALL fail with `missing_resource` naming that resource.

#### Scenario: Host a subset

- **WHEN** the caller runs `tinfra test --only=api` and `api` depends on `db` while `cache` is unrelated
- **THEN** `api` and `db` are acquired, `cache` is not started, and all are released when the run ends

#### Scenario: A test needs a resource that was not selected

- **WHEN** a test needs `cache` and the run was started with `--only=api`
- **THEN** the test fails with a `missing_resource` error naming `cache`

#### Scenario: Reject an unknown name

- **WHEN** the caller runs `tinfra test --only=missing`
- **THEN** it fails with an `unknown_binding` error before acquiring any resource

#### Scenario: Default selection

- **WHEN** the caller runs `tinfra test` without `--only` and the project has not enabled inference
- **THEN** every declared resource is acquired

#### Scenario: Infer the resources of selected files

- **WHEN** inference is enabled and a selected Tinfra test destructures `{ api, sql: db }` in its callback without an explicit `needs` array
- **THEN** the callback receives `api` and `sql`, and the CLI hosts their dependencies but does not host unrelated resources

#### Scenario: Reject dynamic argument keys

- **WHEN** an inferred callback uses a rest or computed property in its binding pattern
- **THEN** the CLI reports the unsupported declaration rather than guessing which resources to host

### Requirement: Add a project to the configuration

`tinfra add <path>` SHALL read the project at `<path>` without running any project code, report what it recognizes with the files that are the evidence and how sure it is, and declare it in `tinfra.config.ts` after the developer confirms. A project that is not a runnable service, such as a library or a plugin module, SHALL be reported as such and declared as nothing. It SHALL change no file when it recognizes nothing, and SHALL say so.

#### Scenario: A service is recognized

- **WHEN** a developer runs `tinfra add services/billing` on a folder with a Go module and a Dockerfile
- **THEN** the report names how it would start, with the files that support it, and asks before writing

#### Scenario: A single-project repository

- **WHEN** a developer runs `tinfra add .` in a repository that holds one project
- **THEN** that project is the one reported and declared

#### Scenario: Not a service

- **WHEN** the path holds a library or a module that is loaded by another program
- **THEN** the report says it is not a runnable service and no file changes

#### Scenario: Not interactive

- **WHEN** `tinfra add <path> --yes` runs
- **THEN** it declares what it recognizes with high or medium confidence without asking

### Requirement: Choose how to start by what the project declares

`tinfra add` SHALL choose how to start a project by how much the project itself declares: a Dockerfile, then the language manifest. It SHALL show the way it did not choose, and `--run=local` or `--run=container` SHALL pick another. It SHALL NOT pick among several Dockerfiles by their names.

#### Scenario: A Dockerfile and a package manifest

- **WHEN** a folder has a Dockerfile and a `package.json`
- **THEN** the report chooses the Dockerfile, shows the script it did not choose and names the flag that picks it

#### Scenario: A Compose service

- **WHEN** the project also has a Compose file that declares it
- **THEN** the report shows it with the `tinfra compose` command that imports it, and `add` neither chooses nor imports it

#### Scenario: Several Dockerfiles

- **WHEN** a folder has `Dockerfile.dev` and `Dockerfile.prod`
- **THEN** the report lists both and asks which

### Requirement: Report the port honestly

`tinfra add` SHALL hand Tinfra's port to the server only when the evidence says how the server takes it. Several port-like settings SHALL be listed with their defaults and none chosen by name; a port a script fixes SHALL be reported as fixed; with no evidence the binding SHALL start the process with no port. It SHALL never use a guessed HTTP path, and a binding with no decided port SHALL NOT be written by `--yes`.

#### Scenario: Several port settings

- **WHEN** a Go configuration declares a `PORT` of a database and a `BASE_PORT` of the server
- **THEN** both are listed with their defaults and the choice is left to the developer

#### Scenario: A script fixes its port

- **WHEN** the start script sets the port inside a shell command
- **THEN** the report says the port is fixed by the script and offers the command it runs

#### Scenario: No port evidence

- **WHEN** nothing says how the server takes its port
- **THEN** the binding is started with no port and is ready once it stays alive

### Requirement: Declare into an existing project file

When `tinfra.config.ts` already exists, `tinfra add` SHALL add the new binding to its default-exported `tinfra` chain, keeping every existing binding and the rest of the file unchanged. It SHALL NOT replace a binding that already has the same name; it SHALL choose another name (a numeric suffix) and say so, including when the same project is added again. When the file does not have a recognizable shape it SHALL change nothing and print the binding to add.

#### Scenario: Add to an existing chain

- **WHEN** `tinfra.config.ts` exports `tinfra.use(docker()).bind('db', postgres())` and `add` recognizes an API
- **THEN** the file keeps `use` and `db` as they were and gains a `bind('api', …)` in the same chain, with the imports it needs

#### Scenario: The name is taken

- **WHEN** a binding named `api` already exists and `add` recognizes another API
- **THEN** the new binding gets a different name and the report names it

#### Scenario: The file has no recognizable shape

- **WHEN** the default export is not a `tinfra` chain the command can extend
- **THEN** the file is unchanged and the binding to add is printed

### Requirement: Preview add writes and offer an environment template

Before writing, `tinfra add` SHALL preview the affected files in the invocation directory. After writing the binding it SHALL create `.env.example` with blank values for detected required variables not supplied by Tinfra if neither `.env` nor `.env.example` exists. It SHALL NOT write to `.env` or load `.env.example`.

#### Scenario: An existing template lacks required names

- **WHEN** `.env.example` exists in the invocation directory and lacks required names
- **THEN** `add` offers to append only the missing names and preserves all existing content; `--yes` leaves the existing template untouched

#### Scenario: Add inspects a nested project

- **WHEN** `tinfra add services/billing` creates a template
- **THEN** it writes `.env.example` next to `tinfra.config.ts`, not in `services/billing`

### Requirement: Run a service without a port

A service SHALL accept `ready: { type: 'started' }` for a process that never listens, such as a background worker. It SHALL be ready once its process has stayed alive for the settling time (default 1 second), SHALL have no `url` output, and SHALL fail with its exit status if the process exits first.

#### Scenario: A worker stays up

- **WHEN** a background worker declares `ready: { type: 'started' }` and keeps running
- **THEN** it is ready after the settling time and dependents may start

#### Scenario: A worker exits early

- **WHEN** the process exits before the settling time has passed
- **THEN** the service fails naming its exit status

### Requirement: Read a service's output

Every service and job SHALL record the lines it prints on standard output and error in a file owned by the session, expose it as the `log` output, and remove it when the resource is released. `logs(outputs)` SHALL read it for a test.

#### Scenario: Wait for a line

- **WHEN** a test calls `logs(binding).waitFor(pattern)`
- **THEN** it resolves with the first matching line, whether already printed or printed later, and rejects after the timeout with the end of the log

#### Scenario: Keep the observer and the error output

- **WHEN** a service has an `observe.output` callback
- **THEN** the callback still receives every line; without one, error output still reaches this process's own

### Requirement: Order resources without passing a value

A service, job or container SHALL accept `dependsOn`, a list of handles or resources that must be ready first. Planning, selection and scoping SHALL treat them as dependencies like references, and reject an unknown target or a loop.

#### Scenario: Wait for a resource whose outputs are not read

- **WHEN** a service lists another binding in `dependsOn`
- **THEN** that binding is acquired and ready first, and `--only` hosts it together with the service

#### Scenario: Share settings between services

- **WHEN** `serviceWith` fixes `cwd`, `env`, `observe` or `dependsOn`
- **THEN** every service it creates uses them, merged under the service's own `env` and appended to its own `dependsOn`

### Requirement: Run a command to completion

`job` SHALL run a command once when the session starts it, be ready when it exits 0, fail the session otherwise with the exit status and the end of its output, and let dependents start only after it succeeds.

#### Scenario: A failing job

- **WHEN** a job exits with a non-zero code
- **THEN** the session fails with that resource's id, and resources that depend on it are not started

### Requirement: Reserve a port before its user starts

`port` SHALL choose a free loopback port as the resource's `port` output. A service SHALL accept `ref(port, 'port')` as its `port` for HTTP or TCP readiness, check it is free before starting, and not receive it as a variable of its own.

#### Scenario: A port needed by an earlier resource

- **WHEN** one resource reads `ref(port, 'port')` and starts before the service that listens on it
- **THEN** both see the same number and the service listens and is probed on it

### Requirement: Apply the project's Vitest configuration

When the project directory has a `vitest.config.*`, `tinfra test` with the Vitest runner SHALL load it, so its `include`, timeouts and plugins apply, while Tinfra's own settings (root, resource outputs, dependency inference) take precedence. A `vite.config.*` SHALL NOT be read as test configuration.

#### Scenario: Keep other test files out

- **WHEN** the project has a `vitest.config.*` whose `include` lists some directories and a nested project has other test files
- **THEN** only the included files run

#### Scenario: No configuration file

- **WHEN** the project has no `vitest.config.*`
- **THEN** Vitest runs with its defaults, as before
