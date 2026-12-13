## MODIFIED Requirements

### Requirement: The command is its own package

The `tinfra` package SHALL provide the public `tinfra` executable. The launcher SHALL use the initiating package manager (npm, pnpm or Bun) to resolve the exact matching version of the separately packaged CLI implementation on demand, without adding it to the library's install or import graph. The existing commands and their runners SHALL remain implemented in `@tinfra/cli`; Vitest SHALL remain an optional peer loaded only when selected.

#### Scenario: Running the command

- **WHEN** a user runs a Tinfra command through `npx tinfra@alpha`, `pnpm dlx tinfra@alpha`, or `bunx tinfra@alpha`
- **THEN** the same package manager resolves the matching CLI, passes the arguments and propagates its exit status without requiring the user to name or install `@tinfra/cli`

#### Scenario: Running with the matching CLI cached

- **WHEN** the matching CLI and its dependencies are cached and npm runs offline
- **THEN** the launcher runs the command without consulting the registry

#### Scenario: A project without Vitest

- **WHEN** `tinfra test --runner=node:test` runs in a project where Vitest is not installed
- **THEN** it runs the tests without loading Vitest

## ADDED Requirements

### Requirement: Create and run a demo project

`tinfra create demo` SHALL create a `tinfra-demo` directory in the current directory and leave a runnable example project there. It SHALL use the initiating package manager to install the matching `tinfra` package, declare a local HTTP service and run its Node test. Existing paths MUST NOT be overwritten.

#### Scenario: First demo

- **WHEN** a user runs `tinfra create demo` through one of the three supported executors from an empty directory on Node
- **THEN** Tinfra creates the project and runs a passing HTTP test without requiring Docker or a separate CLI install, and pnpm and Bun do not require npm

#### Scenario: Existing demo path

- **WHEN** `tinfra-demo` already exists as a file, directory or symbolic link
- **THEN** the command fails without changing that path
