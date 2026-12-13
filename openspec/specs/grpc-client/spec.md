# grpc-client Specification

## Purpose

Invoke unary gRPC services through Tinfra without requiring a Tinfra SDK in the service. ADR 0005 and the protocol-fidelity requirements of TINFRA-SPECIFICATION §6 apply.

## Requirements

### Requirement: Execute unary gRPC methods

The gRPC client SHALL invoke unary methods using the method's fully qualified identity and Protobuf message codecs, expose typed requests and responses, and preserve gRPC status independently of application-level response fields.

#### Scenario: Call an existing unary service

- **WHEN** a caller invokes a supported unary method with a valid request against a compatible service
- **THEN** the client sends the Protobuf request and returns its decoded typed response

#### Scenario: Business rejection is not a transport failure

- **WHEN** a server returns gRPC OK with an application-level rejection in its response message
- **THEN** the client exposes that response without converting the rejection into a gRPC transport error

#### Scenario: Server returns a gRPC failure

- **WHEN** a server completes a call with a non-OK gRPC status
- **THEN** the caller can inspect the status code and details rather than receiving an application-level success

### Requirement: Expose RPC evidence and controls

The client SHALL provide a success-oriented call and a documented result or raw path that preserves gRPC status, response metadata, trailers, and available response data or decode failure. Calls SHALL accept request metadata, deadline and cancellation, and SHALL NOT silently retry non-idempotent operations.

#### Scenario: Inspect a failed exchange

- **WHEN** a unary call fails with a gRPC status and trailers
- **THEN** the result or raw path exposes the status and received trailers without discarding them

#### Scenario: Cancel or expire a call

- **WHEN** a caller cancels an in-flight call or its deadline expires
- **THEN** the client cancels the underlying RPC and reports the appropriate terminal outcome

### Requirement: Secure channel configuration and lifetime

The client SHALL support TLS and explicitly configured credentials, keep secrets out of diagnostics, and require explicit configuration for insecure transport. A client bound to a Tinfra scope SHALL close its channel on scope completion, failure or cancellation, before its dependent service is released.

#### Scenario: Dispose a scoped client

- **WHEN** a test scope ends after creating a client
- **THEN** its channel is closed and the dependent service is subsequently released

#### Scenario: Use local insecure transport

- **WHEN** a caller explicitly selects insecure transport for a loopback service
- **THEN** the client can communicate without TLS and does not infer that configuration from an omitted security setting

### Requirement: Explicit local Unix socket transport

A Tinfra unary gRPC client SHALL accept an explicitly selected local Unix socket with an absolute path. It SHALL preserve the existing typed unary calls, deadlines, cancellation, status and channel disposal behavior. It SHALL NOT treat a socket as a TCP origin, fall back to TCP or weaken validation for HTTP(S) origins.

#### Scenario: Call a local service by socket

- **WHEN** a caller selects an absolute Unix socket path and invokes a unary method on the local server
- **THEN** the request uses that socket and reports the decoded response or the gRPC status through the existing call contract

#### Scenario: Reject an invalid local target without fallback

- **WHEN** a caller supplies a relative socket path, combines the socket with a TCP origin or TLS options, or runs on an unsupported platform
- **THEN** the client rejects the configuration without connecting to a TCP target

#### Scenario: Cancel a local request

- **WHEN** the caller aborts a pending unary call over the socket
- **THEN** the call reports cancellation and the client does not retry the operation
