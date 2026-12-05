# Specification Delta

## Purpose

Let a developer add a project to Luqu without writing its bindings by hand: the CLI reads the project, says what it found and why, and declares it.

## ADDED Requirements

### Requirement: Detect and declare project services

`luqu init` SHALL read the project's files without running any project code, report each service, database or container it recognizes with the files that are the evidence and how sure it is, and declare the recognized ones in `luqu.config.ts` after the developer confirms. It SHALL recognize at least a Dockerfile (with its `EXPOSE`), Docker Compose files, and Node, Go and Python applications. It SHALL NOT write anything when it recognizes nothing, and SHALL say so.

#### Scenario: Several things are found

- **WHEN** a project has a `pyproject.toml` that depends on FastAPI and a Compose file with Postgres
- **THEN** `luqu init` lists an API service and a database, each with its evidence, and asks before writing

#### Scenario: The port can be read

- **WHEN** the evidence says how the server takes its port, such as `EXPOSE 3000` in a Dockerfile or a `--port` argument
- **THEN** the declared binding hands Luqu's port over that way

#### Scenario: The port cannot be read

- **WHEN** nothing says how the server takes its port
- **THEN** the report says so, the binding keeps the port the code declares, and readiness is a TCP check, never a guessed HTTP path

#### Scenario: Nothing is recognized

- **WHEN** the project has no recognizable service
- **THEN** `luqu init` reports it and changes no file

#### Scenario: Not interactive

- **WHEN** `luqu init --yes` runs
- **THEN** it declares what it recognizes without asking

### Requirement: Declare into an existing project file

When `luqu.config.ts` already exists, `luqu init` SHALL add the new bindings to its default-exported `luqu` chain, keeping every existing binding and the rest of the file unchanged. It SHALL NOT replace a binding that already has the same name; it SHALL choose another name and say so. When the file does not have a recognizable shape, it SHALL change nothing and print the bindings to add.

#### Scenario: Add to an existing chain

- **WHEN** `luqu.config.ts` exports `luqu.use(docker()).bind('db', postgres())` and `init` recognizes an API
- **THEN** the file keeps `use` and `db` as they were and gains a `bind('api', …)` in the same chain, with the imports it needs

#### Scenario: The name is taken

- **WHEN** a binding named `api` already exists and `init` recognizes another API
- **THEN** the new binding gets a different name and the report names it

#### Scenario: The file has no recognizable shape

- **WHEN** the default export is not a `luqu` chain the command can extend
- **THEN** the file is unchanged and the bindings to add are printed
