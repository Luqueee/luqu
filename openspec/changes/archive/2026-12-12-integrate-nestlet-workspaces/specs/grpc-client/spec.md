## ADDED Requirements

### Requirement: Explicit local Unix socket transport

A Tinfra unary gRPC client SHALL accept an explicitly selected local Unix socket with an absolute path. It SHALL preserve the existing typed unary calls, deadlines, cancellation, status and channel disposal behavior. It SHALL NOT treat a socket as a TCP origin, fall back to TCP or weaken validation for HTTP(S) origins.

This requirement is proposed. The existing TCP and TLS contract remains in scope and unchanged.

#### Scenario: Call a local service by socket

- **WHEN** a caller selects an absolute Unix socket path and invokes a unary method on the local server
- **THEN** the request uses that socket and reports the decoded response or the gRPC status through the existing call contract

#### Scenario: Reject an invalid local target without fallback

- **WHEN** a caller supplies a relative socket path, combines the socket with a TCP origin or TLS options, or runs on an unsupported platform
- **THEN** the client rejects the configuration without connecting to a TCP target

#### Scenario: Cancel a local request

- **WHEN** the caller aborts a pending unary call over the socket
- **THEN** the call reports cancellation and the client does not retry the operation
