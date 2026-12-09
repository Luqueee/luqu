# Specification Delta

## ADDED Requirements

### Requirement: Enumerate portable page discovery facts

The proposed live-discovery web driver SHALL provide a bounded, cancellable way to enumerate same-page semantic element and link facts through the shared portable contract, without requiring the caller to use engine-specific native objects. Unsupported facts or limits SHALL be explicit. Both built-in engines SHALL pass the same discovery conformance cases using native browser behavior, including normal JavaScript and external resources, without restricting natural requests.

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
