## MODIFIED Requirements

### Requirement: The command is its own package

The `luqu` package SHALL provide the public `luqu` executable. The launcher SHALL use npm to resolve the exact matching version of the separately packaged CLI implementation on demand, without adding it to the library's install or import graph. The existing commands and their runners SHALL remain implemented in `@luqu/cli`; Vitest SHALL remain an optional peer loaded only when selected.

#### Scenario: Running the command

- **WHEN** a user runs `npx luqu@alpha` with a Luqu command
- **THEN** the matching CLI receives its arguments and its exit status is propagated without requiring the user to name or install `@luqu/cli`

#### Scenario: Running with the matching CLI cached

- **WHEN** the matching CLI and its dependencies are cached and npm runs offline
- **THEN** the launcher runs the command without consulting the registry

#### Scenario: A project without Vitest

- **WHEN** `luqu test --runner=node:test` runs in a project where Vitest is not installed
- **THEN** it runs the tests without loading Vitest

## ADDED Requirements

### Requirement: Create and run a demo project

`luqu create demo` SHALL create a `luqu-demo` directory in the current directory and leave a runnable example project there. It SHALL install the matching `luqu` package, declare a local HTTP service and run its Node test. Existing paths MUST NOT be overwritten.

#### Scenario: First demo

- **WHEN** the user runs `npx luqu@alpha create demo` in an empty directory on Node with npm available
- **THEN** Luqu creates the project and runs a passing HTTP test without requiring Bun, Docker or a separate CLI install

#### Scenario: Existing demo path

- **WHEN** `luqu-demo` already exists as a file, directory or symbolic link
- **THEN** the command fails without changing that path
