# Specification Delta

## ADDED Requirements

### Requirement: Generate typed observed test identifier locators

The web model SHALL admit unique observed `data-testid` locators through the existing portable locator contract, with observed provenance and deterministic semantic element identifiers. The typed client SHALL expose them without generated-file imports in tests. Identical canonical inputs SHALL produce stable identifiers and bytes independent of enumeration order; collisions SHALL be diagnosed rather than silently renamed.

#### Scenario: Dynamic content is located but not asserted

- **WHEN** an observed element has a unique test identifier and its text changes between SSR responses or after hydration
- **THEN** the generated client can locate it by the identifier, while discovery does not turn its observed text into an expected value or assertion

#### Scenario: An observed identifier is not authoritative

- **WHEN** a test uses a locator learned from an observed test identifier
- **THEN** the identifier is evidence of a locator in that observed state, not a declaration, assertion, expected text, action outcome or guarantee of later uniqueness or identity

#### Scenario: Identifiers survive reordered observations

- **WHEN** the same canonical observed facts are enumerated in another order
- **THEN** generated model identifiers and bytes are unchanged and any identifier collision is reported

#### Scenario: A generated locator is removed or changed

- **WHEN** an authorized regeneration removes or changes an observed test identifier
- **THEN** the generated model reflects the new observation and a typed reference to a removed element fails type checking rather than resolving another element

### Requirement: Reuse complete saved observation artifacts in CI

Ordinary tests MAY reuse a complete saved generated web artifact set in another clean checkout or CI environment only after checking ownership, artifact and contract digests, matching current verifiable static route evidence and candidates, and complete static enumeration. Saved observation SHALL be identified as historical, not current live coverage. CI reuse SHALL NOT simulate consent or weaken live-observation authorization.

#### Scenario: Complete saved artifacts in a clean checkout

- **WHEN** a clean checkout receives the entire unchanged generated set and its manifest at the effective output root and all locally verifiable evidence matches with complete static enumeration
- **THEN** ordinary tests may use the saved locators without generation or discovery network access, with the historical-evidence warning

#### Scenario: Saved artifacts retain ownership protections

- **WHEN** a saved artifact set is reused
- **THEN** existing ownership and safe-output-root rules apply, every artifact digest and the saved contract digest are checked, and the warning states that running web state and application/service changes were not verified

#### Scenario: Artifact integrity or local evidence fails

- **WHEN** an artifact or manifest is missing, edited, hash-inconsistent, unsafe, or static candidates or route evidence differ, or static enumeration is incomplete
- **THEN** tests fail before resource acquisition and do not treat saved observation as current live state

#### Scenario: Live evidence is checked offline

- **WHEN** `tinfra generate --check` examines a reused observation
- **THEN** it reports live evidence as unknown without launching an application or browser, making discovery requests, or modifying artifacts

#### Scenario: Live regeneration in unattended CI

- **WHEN** CI requests live generation without an existing approved allow policy for that exact execution
- **THEN** it fails closed before application or browser startup rather than treating a generation flag, saved artifacts, or CI execution as consent
