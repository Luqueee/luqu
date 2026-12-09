## Purpose

Describe static discovery of supported framework operations and the source adapter interface. Evidence: `packages/discovery/core/README.md`, `packages/discovery/ts/README.md`, `packages/discovery/go/README.md`, `packages/luqu/README.md` and `tests/projects/methods/`.

## Requirements

### Requirement: Discover contracts without starting the application

Source adapters SHALL analyze supported framework source into portable HTTP contracts without starting the application or generating clients, and SHALL report unsupported or unproven constructs rather than inventing schemas.

#### Scenario: Analyze an Express route

- **WHEN** a selected supported Express route has statically provable request and response schemas
- **THEN** discovery returns its portable contract without importing or executing the application

#### Scenario: Encounter an unproven schema

- **WHEN** discovery cannot establish a required request or response schema
- **THEN** discovery reports an import error rather than emitting a permissive schema

### Requirement: Select supported framework operations

The built-in discovery adapters SHALL support the documented static subsets of Express, Fastify, Fiber and Gin, with selected operation methods defaulting to POST where omitted.

#### Scenario: Discover Fastify schema declarations

- **WHEN** a selected supported Fastify route declares a numeric 2xx response schema
- **THEN** discovery reads its declared JSON schemas without executing the handler

#### Scenario: Reject unsupported Fastify behavior

- **WHEN** a selected route depends on unsupported hooks, shared schemas, third-party plugins or dynamic routes
- **THEN** discovery rejects it instead of inferring their behavior

#### Scenario: Analyze Go source

- **WHEN** a Fiber or Gin source cache miss is analyzed
- **THEN** discovery requires a Go 1.25 toolchain even if a prebuilt helper is used

### Requirement: Register external source adapters

The exported `luqu` object SHALL permit third-party source adapters in an attached `adapters` array to validate options, discover contracts and fingerprint inputs, without overriding built-in source kinds.

#### Scenario: Disable unsafe caching

- **WHEN** a source adapter cannot safely fingerprint its inputs
- **THEN** it can return `undefined` to avoid caching that analysis

### Requirement: Bound static discovery to provable source

Discovery SHALL select explicit operation IDs, methods and paths and report unsupported or unproven constructs instead of treating guesses as contracts. Express SHALL reject request body reads on GET and DELETE; Fastify SHALL require a declared numeric 2xx response schema. Source analysis SHALL NOT require starting the application, but configuration and third-party adapters are trusted executable code, not a sandbox.

#### Scenario: Infer an Express query

- **WHEN** a selected route uses supported constant query field bindings with early string or string-array guards
- **THEN** discovery can infer those parameters; dynamic keys, spreads and unproven values are rejected

#### Scenario: Use a Go analyzer

- **WHEN** a selected Fiber or Gin route uses the supported static subset
- **THEN** the helper analyzes the source into the portable HTTP model; a cache miss requires Go 1.25

Evidence: [ADR 0007](../../../docs/decisions/0007-fastify-source-adapter.md), [ADR 0008](../../../docs/decisions/0008-shared-discovery-core.md), [ADR 0009](../../../docs/decisions/0009-go-source-architecture.md), [TypeScript adapter documentation](../../../packages/discovery/ts/README.md), [Go adapter documentation](../../../packages/discovery/go/README.md). Static analysis is limited to the supported subsets and does not establish application behavior beyond them.

### Requirement: Discover web capabilities with explicit provenance

The web discovery resolver SHALL select supported capabilities from registered adapters, report the actual levels and provenance reached, and respect an explicit level cap. Generic observation (N0) and supported static route discovery (N1) SHALL report unsupported or ambiguous facts rather than guessing. Built-in and third-party implementations SHALL be subject to the same capability contract and conformance checks.

#### Scenario: Only observation is available

- **WHEN** no registered adapter proves a static route convention and an explicitly authorized observation is available
- **THEN** the resolver reports N0 and observed facts, and does not claim N1 route coverage

#### Scenario: Unknown route convention

- **WHEN** a project uses a route convention unsupported by the selected static adapter
- **THEN** discovery reports the limitation without fabricating routes or parameter types

#### Scenario: Discover an SSR framework's declared routes

- **WHEN** a supported Next.js App Router or React Router v7 Framework project uses the documented static subset
- **THEN** its adapter reports page route patterns and source provenance without starting or executing the application
- **AND** dynamic segments are represented as parameters, without inventing parameter values or claiming that a route is reachable at runtime

#### Scenario: Framework routing exceeds the supported subset

- **WHEN** routing uses an unsupported convention, dynamically computed configuration, rewrite or custom root whose effect cannot be established
- **THEN** discovery reports the affected coverage as incomplete and does not silently omit routes or claim the inferred URLs are complete

#### Scenario: SSR page is observed

- **WHEN** an explicitly authorized observation visits a running SSR application
- **THEN** it reports the semantic page facts actually observed independently of the server framework and preserves their observed provenance

#### Scenario: User caps the level

- **WHEN** the caller caps discovery at N0
- **THEN** the resolver does not run N1 or higher discovery

### Requirement: Support bounded framework route conventions

The N1 resolver SHALL use capability adapters implementing a shared technology-neutral contract for Next.js App Router and React Router v7 Framework. Unsupported constructs SHALL be diagnosed instead of evaluated or guessed; API handlers SHALL NOT be presented as pages. Adapter version ranges and behavior SHALL be validated against public framework fixtures before compatibility is claimed.

#### Scenario: Discover Next.js pages

- **WHEN** an App Router project uses page files under `app` or `src/app`, literal segments, single `[id]` segments and route groups
- **THEN** the adapter reports the corresponding page patterns and parameter names with source provenance

#### Scenario: Discover React Router pages

- **WHEN** `app/routes.ts` uses literal `route`, `index`, `layout` and `prefix` helper configurations, including nested routes and `:id` segments
- **THEN** the adapter reports the corresponding page patterns and parameter names with source provenance

### Requirement: Bound explicit live web observation

N0 observation SHALL require consent, be cancellable and obey configured page, depth, time, element and link limits. Luqu SHALL select links only on the initial origin without intercepting browser traffic. It SHALL report incomplete coverage, release owned resources and preserve borrowed applications. Live results SHALL NOT reuse a source-only cache.

#### Scenario: Link leaves the initial origin

- **WHEN** an observed link points outside the initial origin
- **THEN** Luqu does not select it for exploration and reports the omission, without claiming that other browser traffic to that origin is blocked

#### Scenario: Navigation redirects outside the initial origin

- **WHEN** a selected navigation redirects to another origin
- **THEN** observation reports the redirect and does not explore that destination further
- **AND** it does not claim that the redirect request was blocked

#### Scenario: Observation reaches a bound

- **WHEN** traversal or enumeration reaches a configured page, depth, time, element or link limit
- **THEN** it stops or truncates the affected work and reports incomplete coverage rather than presenting a complete route map

#### Scenario: Observation is cancelled

- **WHEN** the caller cancels an active crawl
- **THEN** owned browser resources are released and borrowed application resources remain running

### Requirement: Observe with native browser behavior

N0 observation SHALL use the native Playwright or Puppeteer browser on supported platforms with standard browser isolation and normal JavaScript. Luqu SHALL NOT restrict methods, external resources, redirects or other natural browser traffic, and SHALL NOT automatically click controls or fill or submit forms. Observation SHALL NOT claim network or host containment.

#### Scenario: Page initiates requests and loads external resources

- **WHEN** page JavaScript sends a non-GET request or loads a third-party resource during observation
- **THEN** the browser handles it normally and observation does not report it as blocked by Luqu
- **AND** any resulting real application effects or data disclosures remain possible despite the absence of automatic interactions

#### Scenario: Page contains interactive controls

- **WHEN** an observed page contains buttons or forms
- **THEN** Luqu enumerates supported semantic facts without automatically clicking, filling or submitting them

### Requirement: Release observation resources

Owned browser resources SHALL be released on success, failure and cancellation. The supplied application remains borrowed and SHALL NOT be stopped.

#### Scenario: Observation ends

- **WHEN** observation finishes, fails or is cancelled after creating owned browser resources
- **THEN** those resources are released and the borrowed application remains running

### Requirement: Disclose observation risks and limitations

Before consent and in the observation result, the system SHALL disclose the target, interaction policy, configured bounds and coverage limitations, and that normal JavaScript and browser requests of any method, including third-party traffic, can cause real effects or disclose data. It SHALL report incomplete coverage rather than claim a complete map or traffic containment.

#### Scenario: Consent is not granted

- **WHEN** the user declines explicit live observation
- **THEN** no observation browser is launched or navigation initiated

#### Scenario: Observation coverage is incomplete

- **WHEN** a bound, navigation error, dynamic content or an external redirect limits discovery
- **THEN** the result reports the applicable limitation and does not claim complete coverage
