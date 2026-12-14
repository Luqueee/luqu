# 0019 — gRPC streaming clients and in-test servers

Status: proposed; accepted when the maintainer approves the PR that introduces it. Builds on ADR 0004 and the `grpc-client` capability. Phase 1 (streaming client) is implemented on `feat/grpc-streaming-client` phase 2 (`grpc.serve`) on `feat/grpc-serve` and phase 3 (typed methods) on `feat/grpc-typed-methods`.

## Context

The same sandbox needed to play one peer of a gRPC link: a fake Core that registers with a real gateway and then keeps a **bidirectional stream** (`WorkChannel`) open, receives requests from the gateway, and answers them. `tinfra`'s `grpc.client` is unary only, and an unsupported method fails before the call. The portable model already knows the four kinds (`PortableRpcMethod.kind`: `unary`, `client-streaming`, `server-streaming`, `bidirectional-streaming`), and `importDescriptorSet` reads them from a descriptor set, so the limit is in the client, not in the contract.

The lab wrote the client by hand with `@grpc/grpc-js` and the generated Kena contracts. Three costs showed up:

- The test owned stream plumbing: error sinks after cancel (an unhandled `CANCELLED` became an `uncaughtException`), heartbeats, response correlation.
- Two copies of `@grpc/grpc-js` (the project's and the contract package's) made `ChannelCredentials` fail an `instanceof` check, so the lab loaded the contract's copy by hand.
- Nothing typed the payloads: Kena sends JSON inside a string field, and the typed layer had no say.

A second gap is the opposite direction. The most common fake in an integration test is a **server**: a stand-in for a dependency that answers the calls of the system under test. Tinfra can start processes and containers but has no way to serve a gRPC contract from the test process.

## Decision

### Streaming on the existing client

The client already binds descriptor methods (`client.bind(method)`); the same call now accepts the three streaming kinds and returns a method with `open()` instead of `call()`/`result()`:

```ts
const stream = client.bind(echo).open({ metadata: { 'x-bot-id': botId } });  // bidirectional
await stream.send({ value: 1n });                    // resolves when the transport accepts the message
for await (const reply of stream) { … }              // iterate once; a status other than OK throws StreamCallError
await stream.end();                                  // half-close the sending side
await stream.done;                                   // { status, headers, trailers }; never rejects
stream.cancel();                                     // or abort `signal`, or `await using`

client.bind(count).open({ value: 3n });              // server streaming: AsyncIterable of replies
const upload = client.bind(sum).open();              // client streaming: send(), then finish() → the response
```

- Messages are typed by the descriptor, as unary calls are.
- Cancelling (`cancel()`, an aborted `signal`, or disposing the handle) ends iteration quietly and gives `CANCELLED` in `done`. A late transport error after that never surfaces as an unhandled rejection or uncaught exception; this is the case that cost the sandbox an `uncaughtException`. A client-streaming response that nobody awaits never rejects unhandled either.
- `timeoutMs` is a deadline for the whole stream (`DEADLINE_EXCEEDED`); `signal` cancels it.
- `send()` after the call ended is rejected.
- Metadata is accepted on every kind, unary included.

### A server for a contract

```ts
await using fake = await grpc.serve([
  grpc.handle(registerCore, (request, call) => ({ accepted: true, heartbeatIntervalMs: 2000 })),
  grpc.handle(workChannel, async (requests, stream, call) => {
    await stream.send({ requestId: '1' });
    for await (const answer of requests) { … }
  }),
]);
fake.address;                 // `http://127.0.0.1:<port>`: the `baseUrl` of grpc.client or the system under test
fake.calls;                   // every call received, with metadata and final status, for assertions
await fake.waitFor((call) => call.method.endsWith('/RegisterCore'));
```

Handlers are built with `grpc.handle(method, run)`, typed by the kind of the method (unary and client streaming return the reply; server and bidirectional streaming send through a writer). Throw `GrpcStatusError(code, message)` to fail a call; any other error becomes `INTERNAL`. The handler's `call.signal` aborts when the client cancels. Methods of the same service without a handler answer `UNIMPLEMENTED`; services never named are not registered and are not recorded.

A method without handler answers `UNIMPLEMENTED` and is listed in `calls` with `handled: false`, so a test does not pass by silence. The server listens on loopback only and uses no TLS; it is a test double, not a service.

### One transport copy

Streaming and serving are implemented against the optional peer `@grpc/grpc-js`. A project that also loads generated clients from another package must resolve a single copy, or `ChannelCredentials` fails an `instanceof` check. The documentation says so; making the client explain the mismatch instead of passing on the raw `TypeError` is still to do.

### Transport security

TCP clients accept `security: { kind: 'insecure' }` only for loopback addresses, like the Unix socket transport today. A remote host requires TLS and is out of this ADR.

## Phases

1. Streaming kinds, metadata and cancellation on the client, with an in-process `grpc-js` server fixture in tests. **Done:** `src/protocols/clients/rpc/client/stream.ts`, tests in `test/protocols/clients/rpc/stream`.
2. `grpc.serve` and `grpc.handle`. **Done:** `src/protocols/clients/rpc/server`, tests in `test/protocols/clients/rpc/stream/serve.test.ts`.
3. Typing of messages found at runtime, and a documented place for conventions such as JSON-in-a-string fields. **Done:** `grpc.unary`, `grpc.serverStream`, `grpc.clientStream` and `grpc.bidiStream` (`src/protocols/clients/rpc/methods.ts`) look a method up by its wire name (`package.Service/Method`) in any registry with `getService`, check its kind and return it typed with the request and reply the caller declares, so `bind(...)` and `grpc.handle(...)` need no casts (`@bufbuild/protobuf`'s `DescMethod` does not narrow by kind). The declared shapes are not checked against the descriptor: they are the caller's statement, like a hand-written client. A field that carries JSON in a string (such as `payload` in Kena's `WorkChannel`) stays a `string`; Tinfra does not interpret it, and the application parses it at the edge.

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
