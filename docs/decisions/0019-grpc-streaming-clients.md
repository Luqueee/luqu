# 0019 — gRPC streaming clients and in-test servers

Status: proposed; accepted when the maintainer approves the PR that introduces it. Builds on ADR 0004 and the `grpc-client` capability.

## Context

The same sandbox needed to play one peer of a gRPC link: a fake Core that registers with a real gateway and then keeps a **bidirectional stream** (`WorkChannel`) open, receives requests from the gateway, and answers them. `tinfra`'s `grpc.client` is unary only, and an unsupported method fails before the call. The portable model already knows the four kinds (`PortableRpcMethod.kind`: `unary`, `client-streaming`, `server-streaming`, `bidirectional-streaming`), and `importDescriptorSet` reads them from a descriptor set, so the limit is in the client, not in the contract.

The lab wrote the client by hand with `@grpc/grpc-js` and the generated Kena contracts. Three costs showed up:

- The test owned stream plumbing: error sinks after cancel (an unhandled `CANCELLED` became an `uncaughtException`), heartbeats, response correlation.
- Two copies of `@grpc/grpc-js` (the project's and the contract package's) made `ChannelCredentials` fail an `instanceof` check, so the lab loaded the contract's copy by hand.
- Nothing typed the payloads: Kena sends JSON inside a string field, and the typed layer had no say.

A second gap is the opposite direction. The most common fake in an integration test is a **server**: a stand-in for a dependency that answers the calls of the system under test. Tinfra can start processes and containers but has no way to serve a gRPC contract from the test process.

## Decision

### Streaming on the existing client

A method of kind `server-streaming`, `client-streaming` or `bidirectional-streaming` is callable. The result is a handle, not a promise:

```ts
const channel = client.workChannel({ metadata: { 'x-bot-id': botId } });
channel.send({ request_id, ok: true, payload });   // client or bidirectional
for await (const message of channel) { … }          // server or bidirectional
await channel.close();                              // half-close, then wait for the end
channel.cancel();                                   // abort; never throws afterwards
```

- Messages are typed by the descriptor, as unary calls are.
- Cancellation after `cancel()` or `close()` is absorbed: a late `CANCELLED` never surfaces as an unhandled error. This is the case that cost the lab an `uncaughtException`.
- Deadlines and `AbortSignal` apply to the whole stream. Backpressure follows `send()` returning a promise that settles when the transport accepts the message.
- Call metadata is accepted on every kind, unary included.

### A server for a contract

```ts
await using fake = await grpc.serve(contract, {
  Registry: { registerCore: (request, call) => ({ accepted: true, heartbeat_interval_ms: 2000 }) },
  CoreChannel: { workChannel: async (stream) => { … } },
});
fake.address;      // loopback host:port to give to the system under test
fake.calls;        // every call received, with metadata, for assertions
```

An unhandled method answers `UNIMPLEMENTED` and is listed in `calls`, so a test does not pass by silence. The server listens on loopback only and uses no TLS; it is a test double, not a service.

### One transport copy

Streaming and serving are implemented against the `@grpc/grpc-js` that `tinfra` depends on. The documentation says a project that also loads generated clients from another package must resolve a single copy, and the client reports the `ChannelCredentials` mismatch with that explanation instead of the raw `TypeError`.

### Transport security

TCP clients accept `security: { kind: 'insecure' }` only for loopback addresses, like the Unix socket transport today. A remote host requires TLS and is out of this ADR.

## Phases

1. Client streaming kinds, metadata and cancellation, with an in-process `grpc-js` server fixture in tests.
2. `grpc.serve`, built on the same fixture.
3. Descriptor-driven typing of the payload and a documented place for conventions such as JSON-in-a-string fields (left to the application; Tinfra does not interpret them).

## Out of scope

Reflection, interceptors, retries, and client-side load balancing. Browser (gRPC-web) transports.

## Risks

- Streaming makes the client's surface larger and its failure modes subtler (half-close, trailers after errors). Phase 1 must ship the conformance tests for ordering, cancellation and deadlines before `serve` depends on them.
- A server in the test process shares its event loop with the test. A slow handler delays assertions; handlers must be small and the guide must say so.
- `grpc.serve` can be misused to model behavior the real dependency does not have. The `calls` log and `UNIMPLEMENTED` default are there to keep fakes honest, but they do not check against the real service.

## Alternatives considered

- **Leave streaming to the application.** It works (the lab did it), but every project reimplements cancellation and correlation, and gets the dual-package pitfall.
- **Only a server, no streaming client.** It would cover the common double but not the peer that must open the stream.
- **Run a real gRPC mock process.** It adds a language runtime and a contract copy; an in-process server reuses the contract Tinfra already loaded.
