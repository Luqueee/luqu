## ADDED Requirements

### Requirement: Resolve automatic locators without guessing

Automatic locators SHALL use native browser semantics, omit ambiguous or unsupported candidates, avoid guessing or interaction, and pass shared engine conformance. Live observation requires an explicit request and existing-policy consent; a generation request is not consent.

#### Scenario: An accessible element has a unique semantic locator

- **WHEN** an observed page state exposes an element with a supported role and computed accessible name that uniquely identifies it in that state
- **THEN** the browser driver reports the portable role-and-name locator and its observed evidence, limited to that observed state and without promising it remains unique or unchanged later

#### Scenario: Multiple elements match the same semantic locator

- **WHEN** multiple elements on a page have the same candidate semantic locator
- **THEN** the driver omits that candidate from executable locators and reports the ambiguity without using position or interacting with the elements

#### Scenario: Native semantic capability is unavailable or inconclusive

- **WHEN** the selected browser engine cannot establish a supported semantic role, accessible name or label for a candidate
- **THEN** it reports the unsupported or opaque fact instead of deriving a locator from page structure or guessing

#### Scenario: Enumeration does not interact with the page

- **WHEN** automatic discovery enumerates page semantics and links
- **THEN** it does not click controls, fill or submit forms, and does not treat the absence of such interactions as preventing normal page JavaScript or browser requests

#### Scenario: Locator facts are not assertions

- **WHEN** a unique semantic locator is included in an automatically generated typed model
- **THEN** it is available without per-element acceptance as observed locator evidence only, not as an expected value, action outcome, or behavioral assertion

#### Scenario: Observation has not been requested or consented to

- **WHEN** live discovery has not been explicitly requested or the existing-policy consent has not been obtained
- **THEN** the driver does not launch a browser or navigate to a target

#### Scenario: Generation-before-test requests observation

- **WHEN** generation is requested as part of test execution and live observation is required
- **THEN** Tinfra presents the exact configured command, fixed port, bounds and risks and obtains consent before startup; non-interactive execution fails closed unless an existing approved allow policy applies. The generation flag alone is not consent, and no separate live option is required.

#### Scenario: Conformance covers drivers and selected engines

- **WHEN** shared discovery conformance runs
- **THEN** it has positive bounded-discovery cases for both Playwright and Puppeteer on supported Chromium and explicit unsupported-semantics cases for unvalidated engines; Firefox or WebKit is not reported as verified without passing evidence

#### Scenario: Discovery does not claim hard resource bounds

- **WHEN** a driver reports its navigation deadline and page, element, depth or link limits
- **THEN** Tinfra does not describe them as hard CPU or memory budgets, OS sandboxing or network containment

#### Scenario: Transient accessibility data is private

- **WHEN** Chromium discovery receives accessibility-tree data containing sensitive text
- **THEN** it filters the data in local controller memory immediately, retains only bounded semantic facts, and never logs, serializes, caches or persists the raw reply

#### Scenario: Live conformance proves cleanup across outcomes

- **WHEN** the Chromium conformance suite exercises Playwright and Puppeteer with success, deadline and cancellation cases
- **THEN** each observation uses and closes its own browser, does not interact with page controls, and leaves borrowed applications running

### Requirement: Negotiate bounded discovery by browser engine

Discovery capability SHALL be determined for the selected underlying browser engine, separately from the driver library. Support requires enforcing configured bounds and passing conformance. Unsupported engines SHALL be reported before model completion; Tinfra SHALL NOT substitute guessed locators, unbounded snapshots or another engine. This gate SHALL NOT disable ordinary browsing or browser tests.

#### Scenario: Both drivers pass bounded discovery on supported Chromium

- **WHEN** shared discovery conformance runs using Playwright and Puppeteer with supported Chromium
- **THEN** each driver demonstrates the configured bounds and semantic behavior against the same positive cases before Chromium discovery is declared supported

#### Scenario: Selected engine lacks validated bounded discovery

- **WHEN** discovery selects an engine whose implementation cannot enforce the bounds or has not passed discovery conformance
- **THEN** Tinfra reports bounded discovery as unsupported before claiming model completion, without guessing, taking an unbounded snapshot or silently substituting another engine; ordinary driver use remains available

#### Scenario: Firefox or WebKit support is not demonstrated

- **WHEN** a caller requests automatic discovery through Playwright on Firefox or WebKit without validated bounded-discovery conformance for that engine
- **THEN** discovery reports the selected engine as unsupported and makes no claim that its discovery behavior was verified

#### Scenario: Driver support does not imply engine support

- **WHEN** the same Playwright or Puppeteer driver is used with different underlying browser engines
- **THEN** Tinfra evaluates discovery capability for each selected engine rather than inferring it from the driver name
