## MODIFIED Requirements

### Requirement: Discover web capabilities with explicit provenance

The resolver SHALL report web capabilities, levels, provenance and conflicts, and diagnose unsupported or ambiguous facts without guessing. Automatic selection SHALL use local project and Tinfra configuration evidence. `--type web` MAY resolve ambiguity about source type, but not target, project, command or port. All adapters SHALL follow the same contract.

#### Scenario: Automatically detect one supported web target

- **WHEN** generic `tinfra generate` finds exactly one supported web target from local project and configuration evidence
- **THEN** it selects the existing web adapters without requiring a hand-authored web JSON contract and preserves generation of other configured sources

#### Scenario: Type selection resolves source-type ambiguity only

- **WHEN** source-type detection is ambiguous and the user supplies `--type web`
- **THEN** Tinfra selects web discovery but still reports and refuses to guess any ambiguous web target, project, start command or port

#### Scenario: Several web targets are candidates

- **WHEN** local evidence identifies multiple possible web targets and no existing explicit resource selection uniquely selects one
- **THEN** Tinfra reports the candidates and requires an explicit selection rather than choosing one

#### Scenario: Only observation is available

- **WHEN** no registered adapter proves a static route convention and an explicitly authorized observation is available
- **THEN** the resolver reports N0 and observed facts, and does not claim N1 route coverage

#### Scenario: Unknown route convention

- **WHEN** a project uses a route convention unsupported by the selected static adapter
- **THEN** discovery reports the limitation without fabricating routes or parameter types

#### Scenario: Discover an SSR framework's declared routes

- **WHEN** a supported Next.js App Router or React Router v7 or v8 Framework project uses the documented static subset
- **THEN** its adapter reports page route patterns and source provenance without starting or executing the application
- **AND** dynamic segments are represented as parameters, without inventing parameter values or claiming that a route is reachable at runtime

#### Scenario: Discovery uses bounded installed-package metadata

- **WHEN** a bounded project reader supports explicit installed-manifest reads
- **THEN** a framework adapter requests only its package manifest through that capability and verifies both package identity and supported version
- **AND** unavailable, truncated, mismatched or escaping metadata remains unknown rather than being inferred from a declared dependency or lockfile

#### Scenario: Static SSR routes do not establish auth or runtime reachability

- **WHEN** static analysis reports an SSR route that has not been reached during an authorized observation
- **THEN** the result does not claim that the route is reachable or disclose its authenticated state, and reports authentication or runtime reachability as unknown rather than attempting login or guessing

#### Scenario: Framework routing exceeds the supported subset

- **WHEN** routing uses an unsupported convention, dynamically computed configuration, rewrite or custom root whose effect cannot be established
- **THEN** discovery reports the affected coverage as incomplete and does not silently omit routes or claim the inferred URLs are complete

#### Scenario: SSR page is observed

- **WHEN** an explicitly authorized observation visits a running SSR application
- **THEN** it reports the semantic page facts actually observed independently of the server framework and preserves their observed provenance

#### Scenario: User caps the level

- **WHEN** the caller caps discovery at N0
- **THEN** the resolver does not run N1 or higher discovery

#### Scenario: Combine static SSR routes and observed pages

- **WHEN** an explicit live generation selects supported static route discovery and observation for a Next.js App Router or React Router v7 or v8 Framework application
- **THEN** it combines static route facts with observed semantic page facts, retains static versus observed provenance, and reports conflicts or incomplete coverage. A successful visit establishes reachability only in that observation run and context; it does not establish future reachability or complete coverage.

### Requirement: Bound explicit live web observation

N0 SHALL require an explicit request and existing-policy consent; the request alone is not consent. Before app or browser startup, Tinfra SHALL disclose the exact command, fixed port, target, deadline, page/depth/element/link limits and risks. Non-interactive execution SHALL fail closed without an existing approved allow policy. Static discovery and `generate --check` SHALL stay offline. Live discovery SHALL obey fixed-port, ownership, deadline and coverage protections.

#### Scenario: Dedicated observation browser is closed

- **WHEN** an authorized live observation starts a browser
- **THEN** it owns a dedicated browser process/session for that observation and closes it on success, failure, deadline or cancellation, without borrowing or reusing an existing user browser session

#### Scenario: Raw accessibility data is filtered transiently

- **WHEN** native CDP accessibility data includes sensitive names during observation
- **THEN** it may pass transiently through local controller memory and is immediately filtered to the bounded semantic facts needed for discovery; raw accessibility replies are never logged, serialized, cached or persisted, and consent discloses this handling

#### Scenario: Observation limits are not isolation guarantees

- **WHEN** Tinfra reports its page, depth, time, element or link limits
- **THEN** it does not claim hard CPU or memory enforcement, OS sandboxing, or network containment

#### Scenario: Link leaves the initial origin

- **WHEN** an observed link points outside the initial origin
- **THEN** Tinfra does not select it for exploration and reports the omission, without claiming that other browser traffic to that origin is blocked

#### Scenario: Navigation redirects outside the initial origin

- **WHEN** a selected navigation redirects to another origin
- **THEN** observation reports the redirect and does not explore that destination further
- **AND** it does not claim that the redirect request was blocked

#### Scenario: Observation reaches a bound

- **WHEN** traversal or enumeration reaches a configured page, depth, time, element or link limit
- **THEN** it stops or truncates the affected work and reports incomplete coverage rather than presenting a complete route map

#### Scenario: Observation is cancelled

- **WHEN** the caller cancels an active crawl
- **THEN** owned browser and managed application resources are released and borrowed application resources remain running

#### Scenario: Managed application uses its fixed port

- **WHEN** the user requests live discovery for an application with an unambiguously configured service and grants consent after the command and risk notice are shown
- **THEN** Tinfra starts that configured service on its fixed port, observes it, and stops the process it started when the operation completes, fails or is cancelled

#### Scenario: Fixed port is occupied

- **WHEN** the configured fixed port is occupied before the managed application starts
- **THEN** Tinfra reports the conflict and neither starts the application nor reuses or stops the existing listener

#### Scenario: Observation is declined

- **WHEN** the user declines the execution consent
- **THEN** Tinfra starts neither the application nor an observation browser and reports that live evidence was not collected

#### Scenario: Check remains offline

- **WHEN** `tinfra generate --check` runs for a project that supports web discovery
- **THEN** Tinfra performs local discovery only, starts no application or browser, makes no discovery-generated network requests, and reports missing live evidence instead of claiming current live coverage

#### Scenario: Non-interactive live request fails closed

- **WHEN** live observation is requested in a non-interactive execution without an existing approved allow policy for that exact execution
- **THEN** Tinfra starts neither an application nor a browser and reports that consent is unavailable

#### Scenario: Generation flag does not grant consent

- **WHEN** `tinfra test --generate` is requested and generation requires live observation
- **THEN** Tinfra obtains consent after presenting the exact configured command, fixed port, bounds and risks before any application or browser startup; no separate live option is required

## ADDED Requirements

### Requirement: Minimize and disclose web observation data

Live discovery SHALL minimize collected evidence and disclose privacy risks and ordinary page-request effects before consent and in its results.

#### Scenario: An observed URL contains private components

- **WHEN** navigation or a link URL contains credentials, query parameters or a fragment
- **THEN** discovery may use the URL for navigation but omits its credentials, query and fragment from public evidence and diagnostics, and excludes configured secret values

#### Scenario: A page exposes sensitive visible text

- **WHEN** an observed accessible name or URL path segment may contain sensitive data
- **THEN** the risk notice before consent and the result disclose that visible names and URL path segments may contain sensitive data; Tinfra does not claim generic redaction can identify all such values

#### Scenario: A page sends requests during observation

- **WHEN** page JavaScript sends requests or loads third-party resources during observation
- **THEN** discovery retains only bounded semantic facts and same-origin links needed for discovery, captures no page or network bodies, and discloses before consent and in the result that normal JavaScript and browser requests (including third-party requests) may cause effects or disclose data

### Requirement: Participate in coordinated generation and test execution

Web discovery SHALL contribute to the shared project plan through its existing source adapter. Local resource/importer generators SHALL join through capabilities exposed by existing resources or importers; no second user-maintained registry is needed. Generators declare dependencies explicitly, not from resource or runtime edges.

#### Scenario: Web, non-web and resource generators share one plan

- **WHEN** a project configures web and non-web sources or local resource/importer generators
- **THEN** Tinfra resolves and plans every configured generator together, preserving existing source and resource selection behavior and producing deterministic order from explicit generator dependencies

#### Scenario: Planned outputs collide or a dependency is invalid

- **WHEN** project-wide planning finds duplicate output paths, an unknown generator type, a missing dependency, or a dependency cycle
- **THEN** Tinfra reports the conflict and performs no generation writes or test execution

#### Scenario: Compose name cannot be inferred

- **WHEN** Compose generation has multiple input files, an ambiguous input basename, or an inferred output collision
- **THEN** planning fails before writes and asks for an explicit name; it does not select `stack` or overwrite another output

### Requirement: Order generation before tests

With `tinfra test --generate`, Tinfra SHALL complete planning and local generation before acquiring test resources and SHALL stop tests on failure. Ordinary tests SHALL check local generated artifacts before resource acquisition without generating them. Live database introspection remains explicit and outside project generation and offline checks.

#### Scenario: Generation is explicitly requested before tests

- **WHEN** the user supplies the approved generation-before-test option
- **THEN** Tinfra completes the project-wide plan and all requested local generation before acquiring test resources, and starts no tests if generation fails

#### Scenario: Tests use existing generated web artifacts

- **WHEN** tests run without the generation-before-test option and a required web artifact is missing or stale
- **THEN** Tinfra reports the artifact problem before resource acquisition, without generating it, observing a page, making discovery-generated network requests, or using stale live evidence

#### Scenario: Database introspection remains explicit

- **WHEN** a test or `tinfra generate --check` runs for a project with an introspectable database resource
- **THEN** Tinfra checks only local generation artifacts and does not acquire the database or introspect it; the user must invoke `tinfra introspect` explicitly

#### Scenario: Partial generation fails

- **WHEN** a write fails after one or more planned artifacts were written
- **THEN** Tinfra reports the failed output and the partial result accurately, stops further generation and tests, and does not claim transaction-wide rollback or atomicity

### Requirement: Negotiate bounded discovery by browser engine

The resolver SHALL gate live bounded discovery on the selected underlying browser engine, not the Playwright or Puppeteer driver alone. Support requires enforced bounds and passing conformance. Unsupported engines SHALL be reported without claiming model completion or substituting guesses or unbounded snapshots.

#### Scenario: Bounded discovery is unsupported for the selected engine

- **WHEN** the selected Playwright or Puppeteer browser engine has no implementation proven to enforce discovery bounds and pass shared conformance
- **THEN** the resolver reports bounded discovery as unsupported before claiming model completion, without substituting another engine or guessing; ordinary browser use remains available

#### Scenario: Chromium capability is validated per driver

- **WHEN** bounded discovery is declared supported for Chromium
- **THEN** shared positive conformance has passed for both Playwright and Puppeteer on Chromium; an individual CDP accessibility-node request alone is not treated as proof
