## ADDED Requirements

### Requirement: Contracts ship within the Luqu library

The `luqu` package SHALL contain the contract implementation and expose the existing contract API through `luqu/contracts`. Publicly usable contract types and values SHALL resolve from `luqu` rather than `@luqu/contracts`. The release SHALL NOT require or publish a separate `@luqu/contracts` package. Existing public capability entries SHALL retain their behavior and interoperable contract types.

#### Scenario: Installing the library without a contract package

- **WHEN** a consumer installs the packed `luqu` library without an `@luqu/contracts` package
- **THEN** runtime imports and TypeScript declarations from `luqu/contracts` and the existing capability entries resolve successfully

#### Scenario: Using existing contract capabilities

- **WHEN** a consumer builds an HTTP, RPC or web contract using `luqu/contracts` and passes it to the relevant Luqu capability
- **THEN** the contract is accepted and behaves as before

#### Scenario: Preparing alpha artifacts

- **WHEN** the local release candidate is built
- **THEN** it contains `luqu`, `@luqu/cli`, `@luqu/kit`, `@luqu/workspaces` and the existing Linux x64 and Darwin arm64 analyzer packages, with no `@luqu/contracts` dependency or tarball
