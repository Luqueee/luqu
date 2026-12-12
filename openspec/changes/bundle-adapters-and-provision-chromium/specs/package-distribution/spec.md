# Specification Delta

## MODIFIED Requirements

### Requirement: The `luqu` package is only the library

The proposed `luqu` library SHALL own project primitives, resource and client adapters, and reusable programmatic project operations. It SHALL NOT depend on CLI or Kit. Importing the root SHALL NOT load CLI, Kit, parsers, generators, runners or concrete providers. Root public declarations SHALL resolve without optional runners, native helpers or third-party adapters installed.

#### Scenario: A project that only uses the library

- **WHEN** a project installs only `luqu`, imports it and runs a basic HTTP test with `luqu/node-test`
- **THEN** it succeeds without loading unrelated browser, container, database, parser or generator dependencies or accessing the network to provision them

#### Scenario: Declarations stay self-contained

- **WHEN** a consumer type-checks Luqu's root declarations without optional runners, native helpers or third-party adapter packages installed
- **THEN** its Luqu imports compile without referring to removed Luqu packages or undeclared dependencies

#### Scenario: Select a feature whose dependency is absent

- **WHEN** a programmatic caller selects a third-party feature without its required dependency
- **THEN** the feature reports the missing dependency through its normal error contract, and unrelated capabilities keep working

## ADDED Requirements

### Requirement: Install the built-in adapter dependencies with Luqu

Installing the proposed library SHALL install the JavaScript SDKs and tooling needed for built-in adapters, configuration loading and standalone generation without a separate install command. Installation SHALL NOT download browsers or modify the operating system. Third-party adapters, project-selected Vitest and the platform-native Go helpers retain their existing installation contracts.

#### Scenario: Install Luqu in a clean project

- **WHEN** a project installs packed `luqu` with npm, pnpm or Bun without SDKs in its manifest
- **THEN** Playwright, Puppeteer, database and container SDKs and project tooling resolve from Luqu without installing CLI, Kit, Vitest or a platform Go helper or downloading browsers
