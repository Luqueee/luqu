# Specification Delta

## Purpose

Drive a browser from Luqu tests through a technology-neutral port, with isolated contexts, semantic locators and redacted evidence of what the browser actually sent. Every requirement below is an explicitly proposed future behavior (ADR 0014, status proposed); none is implemented until a maintainer approves the ADR and the phase is applied. LUQU-SPECIFICATION §6.3, §8.3 and §10.5 apply.

## ADDED Requirements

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

A context SHALL record the requests, responses, failures and page errors it observes as typed events with a sequence number and an `observed` evidence label. It MUST redact `authorization`, `cookie`, `set-cookie` and `proxy-authorization` values, SHALL omit bodies unless a limit is configured, and SHALL keep a bounded buffer that counts the events it dropped.

#### Scenario: A browser request is observed

- **WHEN** a page performs a `fetch` request that receives a response
- **THEN** the context exposes a request event and a response event with the same request identifier, method, URL and status, in sequence order

#### Scenario: Sensitive headers are redacted

- **WHEN** an observed request carries an `authorization` or `cookie` header
- **THEN** the exposed event contains the header name but never its value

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

Importing the package SHALL load no browser library and SHALL NOT start a process. This change SHALL ship no engine for a particular browser technology.

#### Scenario: Cold import

- **WHEN** a consumer imports the package entry
- **THEN** no optional peer dependency is loaded and no browser is launched
