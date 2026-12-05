# Specification Delta

## Purpose

Describe how Luqu is distributed so that each package has one responsibility and a user installs only what they use. This capability is proposed; none of it is implemented yet.

## ADDED Requirements

### Requirement: The `luqu` package is only the library

The `luqu` package SHALL contain what a project's `luqu.config.ts` and tests import to describe and use an environment (the `luqu` object, bindings, scopes, values, isolation, typed clients) and SHALL NOT depend on `vite`, `vitest`, a source-discovery package, the code generator, the Compose importer or a logger. Its published declarations SHALL NOT reference those packages. This describes a proposed change, not implemented behavior.

#### Scenario: A project that only uses the library

- **WHEN** a project installs `luqu` and nothing else from Luqu
- **THEN** `import { luqu } from 'luqu'` works, and its installed dependencies are the runtime, contracts, HTTP client and Effect packages only

#### Scenario: Declarations stay self-contained

- **WHEN** the declaration files of `luqu` are type-checked in a project without any discovery package installed
- **THEN** they compile

### Requirement: The command is its own package

The `luqu` executable, its commands (`generate`, `introspect`, `compose`, `test`) SHALL live in `@luqu/cli`, which depends on `luqu`, the discovery packages, the code generator, the Compose importer, `vite` and the logger. `vitest` SHALL be an optional peer of `@luqu/cli`, loaded only when the Vitest runner is used. Installing `@luqu/cli` SHALL provide the `luqu` binary.

#### Scenario: Running the command

- **WHEN** a project installs `luqu` and `@luqu/cli` and runs `luqu test`
- **THEN** the command behaves as before

#### Scenario: A project without Vitest

- **WHEN** `luqu test --runner=node:test` runs in a project where `vitest` is not installed
- **THEN** it runs the tests and does not try to load `vitest`

### Requirement: Runner integrations are subpaths of the library

`luqu/vitest` and `luqu/node-test` SHALL remain subpaths of `luqu`, each loading its runner only when imported, with `vitest` declared as an optional peer dependency of `luqu`. A project that does not use a runner SHALL NOT need it installed.

#### Scenario: Declaring tests with Vitest

- **WHEN** a test file imports `vitest` from `luqu/vitest` and calls `lq.test(vitest)`
- **THEN** it works as before

#### Scenario: A project without Vitest

- **WHEN** a project that does not install `vitest` imports `luqu`
- **THEN** it imports without error and without resolving `vitest`

### Requirement: Source configuration is extended, not imported

The library SHALL declare an empty, extensible `LuquSources` interface and accept `bind(..., { source })` for any kind registered in it. Each discovery package SHALL add its kinds by module augmentation, and `@luqu/cli` SHALL load those packages. A project SHALL type-check `source` options for the kinds whose discovery packages it imports.

#### Scenario: A source of a known kind

- **WHEN** a config imports `@luqu/discovery-ts` types and binds `{ source: { kind: 'express', ... } }`
- **THEN** the options are type-checked against the Express configuration

#### Scenario: A source of an unknown kind

- **WHEN** a config binds a `source` whose kind no installed package registers
- **THEN** the type check fails naming the kind
