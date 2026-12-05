# Specification Delta

## Purpose

Let a developer add one project to Luqu without writing its bindings by hand: the CLI reads that project, says what it found and why, and declares it.

## ADDED Requirements

### Requirement: Add a project to the configuration

`luqu add <path>` SHALL read the project at `<path>` without running any project code, report what it recognizes with the files that are the evidence and how sure it is, and declare it in `luqu.config.ts` after the developer confirms. A project that is not a runnable service, such as a library or a plugin module, SHALL be reported as such and declared as nothing. It SHALL change no file when it recognizes nothing, and SHALL say so.

#### Scenario: A service is recognized

- **WHEN** a developer runs `luqu add services/billing` on a folder with a Go module and a Dockerfile
- **THEN** the report names how it would start, with the files that support it, and asks before writing

#### Scenario: A single-project repository

- **WHEN** a developer runs `luqu add .` in a repository that holds one project
- **THEN** that project is the one reported and declared

#### Scenario: Not a service

- **WHEN** the path holds a library or a module that is loaded by another program
- **THEN** the report says it is not a runnable service and no file changes

#### Scenario: Not interactive

- **WHEN** `luqu add <path> --yes` runs
- **THEN** it declares what it recognizes with high or medium confidence without asking

### Requirement: Choose how to start by what the project declares

When a project can be started more than one way, `luqu add` SHALL choose by how much the project itself declares: a Compose service for it first, then a Dockerfile, then the language manifest. It SHALL show the way it did not choose, and the developer SHALL be able to pick another with `--run=local` or `--run=container`. When a path holds several Dockerfiles it SHALL list them and SHALL NOT pick one by its name.

#### Scenario: A Dockerfile and a package manifest

- **WHEN** a folder has a Dockerfile and a `package.json`
- **THEN** the report chooses the Dockerfile, shows the script it did not choose and names the flag that picks it

#### Scenario: Several Dockerfiles

- **WHEN** a folder has `Dockerfile.dev` and `Dockerfile.prod`
- **THEN** the report lists both and asks which

### Requirement: Report the port honestly

`luqu add` SHALL hand Luqu's port to the server only when the evidence says how the server takes its port. Where the code has several port-like settings it SHALL list each with its default and SHALL NOT choose one by its name. Where the start script fixes the port inside itself, it SHALL say so. Where nothing says, the binding SHALL keep the port the code declares and use a TCP readiness check, never a guessed HTTP path.

#### Scenario: Several port settings

- **WHEN** a Go configuration declares a `PORT` of a database and a `BASE_PORT` of the server
- **THEN** both are listed with their defaults and the choice is left to the developer

#### Scenario: A script fixes its port

- **WHEN** the start script sets the port inside a shell command
- **THEN** the report says the port is fixed by the script and offers the command it runs

#### Scenario: No port evidence

- **WHEN** nothing says how the server takes its port
- **THEN** the binding keeps the declared port and uses a TCP readiness check

### Requirement: Declare into an existing project file

When `luqu.config.ts` already exists, `luqu add` SHALL add the new binding to its default-exported `luqu` chain, keeping every existing binding and the rest of the file unchanged. It SHALL NOT replace a binding that already has the same name; it SHALL choose another name and say so. When the file does not have a recognizable shape it SHALL change nothing and print the binding to add.

#### Scenario: Add to an existing chain

- **WHEN** `luqu.config.ts` exports `luqu.use(docker()).bind('db', postgres())` and `add` recognizes an API
- **THEN** the file keeps `use` and `db` as they were and gains a `bind('api', …)` in the same chain, with the imports it needs

#### Scenario: The name is taken

- **WHEN** a binding named `api` already exists and `add` recognizes another API
- **THEN** the new binding gets a different name and the report names it

#### Scenario: The file has no recognizable shape

- **WHEN** the default export is not a `luqu` chain the command can extend
- **THEN** the file is unchanged and the binding to add is printed
