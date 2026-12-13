## ADDED Requirements

### Requirement: Coordinate project-wide generation

The CLI SHALL derive one project plan from existing source-adapter and resource/importer capabilities without a separate user-maintained registry. Only generators plannable and checkable from local inputs participate. Public planning, checking, and writing APIs SHALL remain Promise-based; implementations MAY use Effect internally.

#### Scenario: Plan source and resource capabilities before writes

- **WHEN** a project configures generators contributed by source adapters and resources or importers
- **THEN** Tinfra derives one deterministic plan without a second user-maintained registry and reports unsupported types, missing or invalid dependencies, cycles, duplicate destinations, and detectable ownership conflicts before writing any output

### Requirement: Keep database introspection explicit

Database schema introspection SHALL remain explicit through `tinfra introspect` because it reads a live database. `tinfra generate --check` SHALL NOT acquire resources to introspect or refresh database schemas.

#### Scenario: Database introspection remains explicit

- **WHEN** a project has a database resource with a schema that can be introspected
- **THEN** project generation and `--check` do not acquire that resource or run introspection; the user must invoke `tinfra introspect` explicitly

### Requirement: Preflight deterministic generation

Each generator SHALL declare a stable identity, kind, outputs, and explicit dependency identities; dependencies SHALL NOT be inferred from resource or runtime graphs. Planning SHALL resolve types and dependencies deterministically and validate unsupported types, missing or invalid dependencies, cycles, destinations, and detectable ownership conflicts before writing.

#### Scenario: Dependencies are explicit

- **WHEN** generators depend on other generator outputs
- **THEN** they declare those generator identities explicitly, and Tinfra does not infer generation dependencies from resource references or runtime ordering

#### Scenario: Compose contributes local infra generation

- **WHEN** a configured Compose importer contributes static infra generation
- **THEN** it joins the project plan without starting Compose services; with one input file having an unambiguous basename, that basename supplies the output name, while multiple input files, an ambiguous basename, or a collision with another planned output requires an explicit name in `compose(..., { name })`

#### Scenario: Compose output name is explicit when needed

- **WHEN** Compose generation cannot infer one unambiguous output name or its inferred output collides with another planned output
- **THEN** planning fails before writes with a diagnostic requesting an explicit Compose name; it does not choose `stack`, overwrite another output, or resolve the collision arbitrarily

#### Scenario: Compose honors the shared output root

- **WHEN** a Compose generator has an explicit or inferred name
- **THEN** it writes or checks `<effective-output-root>/<name>/infra.ts`, using the CLI output root before the project default and preserving `.tinfra/<name>/infra.ts` when neither is configured

#### Scenario: Standalone generation executes the coordinated plan

- **WHEN** `tinfra generate` is invoked
- **THEN** it plans and executes all configured local project generators while preserving existing source and resource selection behavior

#### Scenario: Generation before tests stops on failure

- **WHEN** the approved `tinfra test --generate` option is requested and planning or any generation write fails
- **THEN** Tinfra reports the failure and partial result and starts neither test resources nor tests

#### Scenario: A write fails after earlier outputs succeed

- **WHEN** a generator write fails after earlier planned outputs were written
- **THEN** Tinfra identifies the failed output and reports which planned outputs were written or remain, stops further generation, and makes no transaction-wide atomicity or rollback claim

### Requirement: Resolve one output root across generators

All generators SHALL share one effective output root: CLI override first, project-configured default next, and existing per-generator paths otherwise. Resolve it from the project root, reject traversal and symlink escape, and use the same root and plan for generation and `--check`. Keep each writer's ownership protections; do not imply new manifest ownership or stronger protection where a source writer provides none.

#### Scenario: CLI output root overrides project default

- **WHEN** the project configures an output root and the CLI supplies an output-root override
- **THEN** every generator uses the CLI root, and `--check` resolves that same root and planned outputs

#### Scenario: Output root defaults to project configuration

- **WHEN** the CLI supplies no output-root override and the project configures an output root
- **THEN** all generators use that configured root consistently

#### Scenario: No shared output root is configured

- **WHEN** neither a CLI override nor a project output root is present
- **THEN** each generator retains its existing default output paths

#### Scenario: Output path escapes the project root

- **WHEN** output-root resolution encounters traversal or a symbolic-link escape
- **THEN** generation and `--check` reject it without writing

#### Scenario: Standalone Compose output is independent of project configuration

- **WHEN** `tinfra compose` is invoked to write or check a named stack
- **THEN** `--output <path>` selects the root for both operations, `.tinfra` remains the fallback when omitted, and the standalone command does not load or evaluate `tinfra.config.ts`

### Requirement: Keep checks offline and live observation consent-gated

`--check` SHALL inspect local artifacts without mutation, app/browser startup, observation or discovery network requests, and SHALL NOT claim current live drift from missing or stale evidence. Static generation SHALL NOT start apps or browsers. Live observation during generation requires existing-policy consent after the command, fixed port, bounds and risks are presented; the request flag is not consent. Non-interactive execution fails closed without an existing approved allow policy.

#### Scenario: Check remains local and non-mutating

- **WHEN** `tinfra generate --check` runs with generators that can use live observation
- **THEN** it checks local inputs and artifacts only, leaves outputs unchanged, starts no application or browser, makes no discovery-generated network requests, and reports missing or unknown live evidence without claiming current live coverage

#### Scenario: Static generation needs no live observation

- **WHEN** configured generation can be planned from local inputs
- **THEN** generation completes without starting an application or browser

#### Scenario: Live observation is needed during generation

- **WHEN** a user explicitly requests generation that requires live observation
- **THEN** Tinfra presents the exact configured command, fixed port, bounds, and effects and privacy risks, obtains existing-policy consent before any application or browser startup, and uses no other command or port

#### Scenario: A generation flag is not consent

- **WHEN** a generation request includes the generation-before-test option but live observation is needed
- **THEN** Tinfra does not start an application or browser until consent is obtained, and non-interactive execution fails closed unless an existing approved allow policy applies
