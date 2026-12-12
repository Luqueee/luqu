## MODIFIED Requirements

### Requirement: Publish the URL only after the application answers

Proposed: A workspace SHALL publish `url` only after the runtime's endpoint answers the configured readiness path with a 2xx status, without following redirects, within the configured timeout. A workspace failure, cancellation or invalid endpoint SHALL fail the resource without publishing `url`.

#### Scenario: Application is not listening yet

- **WHEN** the runtime reports an endpoint before the readiness path answers 2xx
- **THEN** `url` stays empty and dependents wait

#### Scenario: The workspace exits while waiting

- **WHEN** the workspace fails before the readiness path answers
- **THEN** the resource fails with that failure and the session releases it

### Requirement: Accept a runtime through a conformance suite

Luqu SHALL export `runWorkspaceRuntimeConformance`. A runtime SHALL be accepted when it passes: an endpoint that Luqu accepts and confirmed release, distinct endpoints for concurrent workspaces, rejection of a cancelled acquisition, and idempotent connection close.

#### Scenario: A runtime violates the port

- **WHEN** concurrent workspaces of one connection report the same endpoint, or an endpoint Luqu would refuse
- **THEN** the suite reports a failing check

## ADDED Requirements

### Requirement: Accept only endpoints that are safe to probe

Proposed: A workspace endpoint SHALL be an origin with an `https:` scheme for any host, or an `http:` scheme for a loopback address (`127.0.0.1` or `[::1]`), and SHALL carry no path other than `/`, query, fragment or credentials. An invalid endpoint SHALL fail the resource with an error that does not include the URL.

#### Scenario: Reach a remote workspace over HTTPS

- **WHEN** the runtime reports `https://sandbox.example.dev`
- **THEN** Luqu probes `https://sandbox.example.dev` plus the readiness path and publishes `https://sandbox.example.dev` as `url`

#### Scenario: Refuse an endpoint it should not probe

- **WHEN** the runtime reports plain `http:` for a non-loopback host, credentials, a path, a query or an unparsable value
- **THEN** the resource fails with `Workspace returned an invalid endpoint`, nothing is requested and `url` stays empty

### Requirement: Run workspaces whose death the runtime cannot report

Proposed: A runtime MAY omit `failed` from a workspace instance. Luqu SHALL then publish `url` after readiness as usual and SHALL NOT expose a `failed` signal for that resource.

#### Scenario: No failure signal

- **WHEN** a workspace instance has no `failed` promise
- **THEN** the resource still becomes ready and releases normally
