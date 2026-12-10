# Specification Delta

## ADDED Requirements

### Requirement: Discover stable test identifiers within observed pages

During explicitly requested and authorized bounded live discovery, the portable discovery contract SHALL expose non-empty `data-testid` values as observed locator candidates, including on elements without an accessible role or name. A candidate SHALL become executable only when its exact value uniquely identifies one element in the observed page state. Both built-in drivers SHALL implement the same portable behavior.

#### Scenario: An element has only a test identifier

- **WHEN** an observed element has a non-empty `data-testid` unique in that page state but no supported semantic role or name
- **THEN** discovery exposes a portable `testId` locator as observed evidence without guessing its content or behavior

#### Scenario: Semantic and test identifier locators coexist

- **WHEN** an element has both a unique supported role and accessible name and a unique `data-testid`
- **THEN** discovery prefers the semantic locator and does not create duplicate element identities for the two candidates

#### Scenario: An element has multiple supported unique locators

- **WHEN** an element has multiple supported unique locators
- **THEN** discovery applies the existing preference order: role/name, label, test identifier, then text

#### Scenario: One locator candidate is ambiguous

- **WHEN** a candidate locator is ambiguous but another supported candidate uniquely identifies the element
- **THEN** discovery may use the unique candidate and never substitutes a positional selector

#### Scenario: A test identifier is empty or duplicated

- **WHEN** `data-testid` is empty or the same exact value occurs on multiple elements in the observed page state
- **THEN** that test identifier is not emitted as an executable locator, and ambiguity is diagnosed without positional selection; another independently unique supported locator may still identify an element

#### Scenario: A test identifier contains selector metacharacters

- **WHEN** a unique identifier contains quotes, backslashes or other selector metacharacters
- **THEN** the portable locator resolves the exact attribute value through either driver without selector injection or changing the value

#### Scenario: Enumeration cannot establish uniqueness

- **WHEN** traversal or capture is truncated, unsupported or otherwise insufficient to establish uniqueness over the observed page state
- **THEN** discovery reports the affected coverage as incomplete and does not claim that an affected identifier is uniquely executable

#### Scenario: Shared conformance covers discovery

- **WHEN** discovery conformance runs for Playwright and Puppeteer on supported Chromium
- **THEN** the same cases cover unique, missing, empty, duplicate and escaped identifiers and semantic preference using browser behavior; unvalidated underlying engines remain unsupported for discovery rather than inheriting the driver's status

#### Scenario: Each underlying engine is evaluated independently

- **WHEN** discovery support is evaluated for a selected underlying browser engine
- **THEN** shared conformance validates that engine independently rather than inferring support from the driver

#### Scenario: Observation data and natural page behavior

- **WHEN** identifiers are captured
- **THEN** existing limits, cancellation, privacy and protected-value handling apply, no page or network bodies are captured, and discovery neither interacts with controls nor claims that normal page requests are blocked
