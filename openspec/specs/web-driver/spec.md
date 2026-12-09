# web-driver Specification

## Purpose

Drive a browser from Luqu tests through a technology-neutral port, with isolated contexts, semantic locators and redacted evidence of what the browser actually sent. This describes the port, request log, launch values, conformance suite and built-in browser engines of `@luqu/web`. LUQU-SPECIFICATION §6.3, §8.3 and §10.5 apply.

## Requirements

### Requirement: Launch and release browsers through a port

The system SHALL define a driver port that launches a browser, opens isolated contexts and pages, and releases them, without exposing a vendor API. Closing a browser or a context SHALL be idempotent, and aborting a launch SHALL release whatever the launch had acquired.

#### Scenario: Close twice

- **WHEN** a caller closes a browser or a context that is already closed
- **THEN** the second close completes without error and without side effects

#### Scenario: Abort during launch

- **WHEN** the abort signal fires while a driver is launching a browser
- **THEN** the launch rejects and no browser process or context remains open

#### Scenario: Release after a failed test

- **WHEN** a test fails after opening a browser and a page through a `using` scope
- **THEN** the page, its context and the browser are released when the scope ends

### Requirement: Isolate contexts

Each context SHALL have its own events and its own session state; closing a context SHALL close its pages and end its event stream.

#### Scenario: Events do not cross contexts

- **WHEN** two contexts of one browser each perform a request
- **THEN** each context observes only its own request

#### Scenario: Closing ends the stream

- **WHEN** a context is closed while a caller iterates its events
- **THEN** the iteration ends and no event is delivered afterwards

### Requirement: Locate elements semantically

The port SHALL locate elements only through a typed locator: role with an optional accessible name, label, test identifier or text, in that order of preference. It SHALL NOT accept a raw CSS or positional selector string.

#### Scenario: Locate by role and name

- **WHEN** a caller locates `{ by: 'role', role: 'button', name: 'New user' }`
- **THEN** the driver receives that locator unchanged and resolves it to the matching element

#### Scenario: A selector string does not compile

- **WHEN** a caller passes a CSS selector string where a locator is expected
- **THEN** type checking fails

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

### Requirement: Query observed requests

The request log SHALL return the observed requests that match a method, URL and resource kind, in sequence order, and SHALL return an empty result, not an error, when nothing matches.

#### Scenario: Find by method and URL

- **WHEN** a caller queries for `GET` requests whose URL matches a pattern
- **THEN** only the matching requests are returned, oldest first

#### Scenario: Nothing matches

- **WHEN** a caller queries for a request that was never made
- **THEN** the result is empty

### Requirement: Provide browser and page values for a project

The package SHALL provide a `launch` function that returns a disposable browser from a driver value, and a page opener that resolves relative navigation against a base URL and attaches the request log of its context. Disposing a page SHALL close its context.

#### Scenario: Relative navigation

- **WHEN** a page opened with a base URL navigates to `/users`
- **THEN** the driver receives the absolute URL formed from the base URL and the path

#### Scenario: Dispose a page

- **WHEN** a disposable page goes out of scope
- **THEN** its context is closed and its events stop

### Requirement: Verify drivers with a conformance suite

The package SHALL export a conformance suite that every driver must pass. The suite SHALL reject a driver that does not close idempotently, leaks events between contexts, or leaves resources after an aborted launch.

#### Scenario: A conforming driver passes

- **WHEN** the suite runs against a driver that honors the lifecycle and isolation rules
- **THEN** every check passes

#### Scenario: A violating driver is rejected

- **WHEN** the suite runs against a driver whose second `close` throws
- **THEN** the suite reports a failing check that names that rule

### Requirement: Keep browsers out of the minimal path

Importing the package SHALL load no browser library and SHALL NOT start a process. The Playwright peer SHALL be loaded only when the Playwright driver is launched, and users who do not use the driver SHALL NOT need it or a browser binary.

#### Scenario: Cold import

- **WHEN** a consumer imports the package entry without the optional peer installed
- **THEN** the import succeeds, no optional peer dependency is loaded and no browser is launched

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

### Requirement: Provide a second engine for the shared browser port

The system SHALL provide a Puppeteer driver value implementing the same `WebDriver` contract as the Playwright driver. The built-in drivers SHALL expose their native pages as `unknown`, so that their optional peers remain independently installable without unsafe type assertions. The optional peer SHALL load only on launch; import, creation and launch SHALL NOT download browsers.

#### Scenario: Both engines serve the same consumer

- **WHEN** a caller supplies either driver to the same portable browser workflow
- **THEN** the workflow uses the same port for navigation, locators, observations and disposal without engine-specific code

#### Scenario: An unsupported browser is requested

- **WHEN** a caller requests a browser the selected driver cannot launch
- **THEN** the driver rejects the request rather than silently selecting another browser

#### Scenario: Puppeteer is asked for an unsupported browser

- **WHEN** a caller requests Firefox or WebKit from the Puppeteer driver
- **THEN** it rejects the request explicitly; the initial Puppeteer driver supports Chromium

#### Scenario: Puppeteer prerequisites are absent

- **WHEN** the Puppeteer peer or required browser is absent
- **THEN** launch fails with a relevant installation instruction and does not download the browser

### Requirement: Validate equivalent behavior across engines

The system SHALL run the same applicable driver conformance checks and real-page fixture for both engines. Semantic locators SHALL use computed accessible roles and names. Both drivers SHALL preserve isolation, event correlation, redaction and cancellation cleanup. Body capture SHALL follow the existing bounded-capability contract.

#### Scenario: Accessible matching differs between engines

- **WHEN** browser libraries calculate accessible names or resolve locators differently
- **THEN** matching results MAY differ across engines or browsers

#### Scenario: A semantic locator uses an implicit role

- **WHEN** the same fixture exposes an element with an implicit role and a computed accessible name
- **THEN** both engines resolve the portable role-and-name locator to that element

#### Scenario: A driver violates the shared contract

- **WHEN** either driver fails an applicable conformance check
- **THEN** the shared suite reports the failing rule and does not silently skip it

#### Scenario: Body capture is unavailable

- **WHEN** a caller requests bounded capture in a direction the selected engine cannot guarantee
- **THEN** the system rejects the request explicitly without presenting an incomplete capture as a valid prefix

### Requirement: Enumerate portable page discovery facts

The live-discovery web driver SHALL provide a bounded, cancellable way to enumerate same-page semantic element and link facts through the shared portable contract, without requiring the caller to use engine-specific native objects. Unsupported facts or limits SHALL be explicit. Both built-in engines SHALL pass the same discovery conformance cases using native browser behavior, including normal JavaScript and external resources, without restricting natural requests.

#### Scenario: Discover accessible page elements

- **WHEN** an observed page contains a supported accessible element and same-origin link
- **THEN** both engines report portable semantic facts and link destinations with enough evidence to identify their origin

#### Scenario: Incomplete enumeration

- **WHEN** an engine cannot enumerate a requested fact or a bound is reached
- **THEN** it reports the limitation or truncation rather than returning an apparently complete result

#### Scenario: Browser performs natural page requests

- **WHEN** an observed page runs JavaScript that sends a non-GET request and loads an external resource
- **THEN** both engines allow the browser to handle those requests normally and do not claim Luqu blocked them
- **AND** Luqu does not automatically click, fill or submit controls

#### Scenario: Both engines observe running SSR applications

- **WHEN** each engine observes running Next.js App Router and React Router Framework fixtures with explicit consent
- **THEN** it reports the semantic facts actually observed and any bounds or incomplete coverage, independently of the server framework

#### Scenario: Enumeration reaches its configured bound

- **WHEN** a page exceeds an element or link limit
- **THEN** both engines report truncation instead of presenting the enumeration as complete

### Requirement: Inject a typed web client into tests

The web integration SHALL provide a test-scoped, typed client through the Luqu test context, without requiring test authors to import generated files. The client SHALL use the existing browser driver port, work with both Playwright and Puppeteer, and preserve per-test page isolation and disposal on success, failure and cancellation. The application service SHALL retain its configured lifecycle and fixed-port behavior.

#### Scenario: Exercise a declared page

- **WHEN** a test receives the web client and opens a declared page, fills and clicks declared elements, and reads another declared element
- **THEN** the operations use that page's generated semantic locators through the selected browser driver

#### Scenario: Independent tests

- **WHEN** two tests use the same application binding
- **THEN** their browser pages and contexts are isolated and released with their respective tests

#### Scenario: Page action fails

- **WHEN** navigation or an element action fails
- **THEN** the failure is reported and the test-scoped browser resources are released
