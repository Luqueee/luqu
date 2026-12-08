# Web driver specification delta

## ADDED Requirements

### Requirement: Provide a Playwright driver value

The system SHALL provide a Playwright driver implementing the existing `WebDriver` port, with its native page exposed as `unknown`. It SHALL use an explicitly installed compatible optional peer and SHALL NOT download browser binaries as a side effect of import, driver creation or launch. Missing dependencies or browser binaries SHALL produce an actionable error identifying how to install the missing prerequisite.

#### Scenario: Drive an installed browser

- **WHEN** a caller launches the Playwright driver with an installed compatible peer and browser
- **THEN** it receives a browser whose contexts and pages implement the existing port

#### Scenario: Browser is absent

- **WHEN** launch requires a browser binary that is not installed
- **THEN** launch fails with an installation command and does not download the binary

#### Scenario: Peer is absent

- **WHEN** the Playwright driver is launched without its optional peer
- **THEN** launch fails with an actionable dependency installation instruction

### Requirement: Map browser actions and observations to the port

The Playwright driver SHALL map navigation and all portable locator and element actions to browser behavior, preserve per-context request identities across request, response and failure events, and emit page errors through the context event stream. It SHALL honor the port's lifecycle, cancellation and isolation requirements. Browser observations SHALL pass through the existing redaction and bounded-log policy; server-side requests SHALL NOT be represented as browser observations.

#### Scenario: Semantic interactions on a real page

- **WHEN** a caller uses role and accessible name, label, test identifier or text to locate an element on a fixture page
- **THEN** the corresponding portable actions operate on the matching element and report failures according to the port

#### Scenario: Observed request and response

- **WHEN** a page sends a fetch or XHR request and receives a response
- **THEN** its context records correlated request and response events and the exposed log redacts sensitive headers

#### Scenario: Isolation and disposal

- **WHEN** two contexts use independent cookies and requests and one context closes
- **THEN** neither its session state nor its events appear in the other context, and its event stream terminates

### Requirement: Declare body capture capability

Each driver SHALL declare whether it supports bounded request and response body capture. If capture is requested for an unsupported direction, the system SHALL report that capability as unavailable explicitly rather than silently omit a body or present it as empty. A driver SHALL NOT claim bounded capture unless it can enforce the bound during collection, including transient buffers and queued events.

#### Scenario: An unsupported capture is requested

- **WHEN** a caller requests response body capture from a driver that does not support it
- **THEN** the system reports that response body capture is unavailable

#### Scenario: A capture loses its beginning

- **WHEN** an enabled capture cannot establish that the retained bytes begin at the start of the response
- **THEN** it reports the capture as incomplete and does not present the bytes as a valid prefix

#### Scenario: Body capture is disabled

- **WHEN** a caller does not request bodies
- **THEN** requests and responses remain observable without collecting their bodies

### Requirement: Verify real-page driver conformance

The shared driver conformance suite SHALL cover navigation, semantic locators and browser observation against a self-contained fixture in addition to lifecycle, cancellation and isolation. The Playwright implementation SHALL pass those checks in a dedicated CI job with explicitly installed browser binaries, independently of the browser-free fast verification path.

#### Scenario: Conforming engine runs the suite

- **WHEN** the suite exercises a Playwright driver against its real local fixture
- **THEN** all applicable lifecycle, isolation, navigation, locator and observation checks pass

#### Scenario: An engine violates a portable behavior

- **WHEN** an engine fails a real-page conformance rule
- **THEN** the suite reports the failing rule rather than silently skipping it

## MODIFIED Requirements

### Requirement: Record redacted evidence of browser requests

A context SHALL record requests, responses, failures and page errors as sequenced `observed` events, redact `authorization`, `cookie`, `set-cookie` and `proxy-authorization` values, omit unrequested bodies, and count events dropped from its bounded buffer. Unavailable complete request or response headers SHALL be explicitly marked incomplete in both raw and redacted events; missing names SHALL NOT be treated as evidence of absence.

#### Scenario: A browser request is observed

- **WHEN** a page performs a `fetch` request that receives a response
- **THEN** the context exposes a request event and a response event with the same request identifier, method, URL and status, in sequence order

#### Scenario: Sensitive headers are redacted

- **WHEN** an observed request carries an `authorization` or `cookie` header and complete headers are available
- **THEN** the exposed event contains the header name but never its value

#### Scenario: Closing with request headers pending

- **WHEN** a request or response was observed but its complete headers remain unavailable when its context closes
- **THEN** the context delivers the event with the available headers marked incomplete and terminates without waiting indefinitely
- **AND** unavailable header names, including sensitive names, MAY be missing rather than inferred

#### Scenario: Independent requests continue

- **WHEN** one request's headers remain pending while another request completes
- **THEN** the completed request and response remain observable without waiting for the first request
- **AND** each request is recorded before its own response or failure even if independent requests are recorded in a different order

#### Scenario: Buffer overflow is reported

- **WHEN** more events arrive than the buffer holds
- **THEN** the oldest events are discarded and the dropped-event counter reports how many

### Requirement: Keep browsers out of the minimal path

Importing the package SHALL load no browser library and SHALL NOT start a process. The Playwright peer SHALL be loaded only when the Playwright driver is launched, and users who do not use the driver SHALL NOT need it or a browser binary.

#### Scenario: Cold import

- **WHEN** a consumer imports the package entry without the optional peer installed
- **THEN** the import succeeds, no optional peer dependency is loaded and no browser is launched
