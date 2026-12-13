# Specification Delta

## Purpose

Let a developer add one project to Tinfra without writing its bindings by hand: the CLI reads that project, says what it found and why, and declares it.

## ADDED Requirements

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
