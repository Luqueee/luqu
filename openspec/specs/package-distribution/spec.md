# package-distribution Specification

## Purpose

Describe how Luqu is distributed so that each package has one responsibility and a user installs only what they use.

## Requirements

### Requirement: The `luqu` package is only the library

The `luqu` package SHALL contain what a project's `luqu.config.ts` and tests import to describe and use an environment (the `luqu` object, bindings, scopes, values, isolation, typed clients) and SHALL NOT depend on `vite`, `vitest` as a dependency, a source parser package (`@luqu/discovery-ts`, `@luqu/discovery-go`), the code generator, the Compose importer or a logger. Its published declarations SHALL NOT reference those packages.

#### Scenario: A project that only uses the library

- **WHEN** a project installs `luqu` and nothing else from Luqu
- **THEN** `import { luqu } from 'luqu'` works, and its installed dependencies are the runtime, contracts, discovery (types only), HTTP client and Effect packages, with no parser, code generator, `vite` or logger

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

### Requirement: Source shapes live in the foundation package

The options of each built-in source kind (`express`, `fastify`, `fiber`, `gin`) SHALL be defined in `@luqu/discovery`, which has no dependencies, and re-exported by the parser packages. `LuquSources` SHALL map each kind to its options, and the library SHALL accept `bind(..., { source })` for any kind in it. A project SHALL extend `LuquSources` by module augmentation to add a custom kind.

#### Scenario: A source of a built-in kind

- **WHEN** a config binds `{ source: { kind: 'express', ... } }` with only `luqu` installed
- **THEN** the options are type-checked against the Express options

#### Scenario: A source of a custom kind

- **WHEN** a project augments `LuquSources` with a `custom` kind and binds a source of that kind
- **THEN** the options are type-checked against the augmentation

#### Scenario: A source of an unknown kind

- **WHEN** a config binds a `source` whose kind is not in `LuquSources`
- **THEN** the type check fails
