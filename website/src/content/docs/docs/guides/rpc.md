---
title: Call a gRPC method
description: Call unary and streaming gRPC methods from TypeScript with protobuf descriptors, configure transport security and inspect RPC results.
---

Use `tinfra` to call a running gRPC service without changing the server. You need its address and a generated protobuf service descriptor for the method you want to call. The client is backed by grpc-js and is separate from the HTTP contract client: a portable RPC contract describes methods and messages, while the runtime call uses a protobuf method descriptor.

```ts
import { grpc } from 'tinfra';
import { ExampleService } from './gen/example_pb.js';

await using client = grpc.client({
  baseUrl: 'http://127.0.0.1:50051',
  security: { kind: 'insecure' },
});

const method = client.bind(ExampleService.method.get);
const response = await method.call({ id: '123' }, { timeoutMs: 5000 });
console.log(response);
```

Replace `ExampleService`, the method and input with those from your schema, and point `baseUrl` at your running service. `call()` resolves to the decoded response, which you can assert in your test, and throws `UnaryCallError` for a failed result. Use `result()` when you need the status and evidence even on failure:

```ts
const result = await method.result(
  { id: '123' },
  {
    timeoutMs: 5000,
    signal: AbortSignal.timeout(6000),
    metadata: { authorization: ['Bearer example'], 'request-bin': [new Uint8Array([0, 255])] },
  },
);
console.log(result.status, result.headers, result.trailers);
if ('error' in result) console.error(result.error, result.decodeError);
else console.log(result.data);
```

Metadata maps keys to arrays of strings or bytes. The result can include decoded data even on failure; `decodeError` separately reports a decoding failure. Dispose the client with `await using` as shown, or explicitly call `await client[Symbol.asyncDispose]()`.

## Connections and limits

Security is explicit. Use `http://` with `{ kind: 'insecure' }` only for a trusted endpoint. For TLS use an `https://` base URL and `{ kind: 'tls', ca?, cert?, key? }`; client certificate and key must be supplied together. URL credentials are rejected. For a trusted local POSIX service, use `socketPath: '/run/user/1000/service.sock'` with `{ kind: 'insecure' }` instead of `baseUrl`. The path must be absolute; Unix sockets do not use TLS, do not fall back to TCP, and are not supported on Windows. Socket and directory permissions control access.

Streaming methods (client-, server- and bidirectional) bind the same way and use `open()` instead of `call()`; see ADR 0019. Deadlines, cancellation, metadata and channel disposal apply to both TCP and Unix sockets. If connection setup fails, check URL scheme against the security kind, certificate/key pairing, endpoint availability and socket permissions before changing the test.

## Contracts and other protocols

Import a compiled protobuf descriptor set with `importDescriptorSet` from `tinfra`; it produces a portable RPC contract. `generateClients` from `tinfra` can generate client artifacts from that contract and the descriptor bytes. See [generation](/docs/guides/generation/) for the import, ownership and check workflow. The descriptor must contain the files and method definitions needed by the selected methods. Generated clients bind every method kind: a unary method exposes `call()` and a streaming method exposes `open()`, as in the runtime client above.

Tinfra also provides HTTP and web clients and resource adapters such as Redis and databases, but a Redis resource URL is not a generated Redis protocol client. Use the appropriate native client for protocols without a Tinfra client rather than assuming Kafka, MQTT or WebSocket support. Tinfra can manage service lifecycles independently of the protocol. For an example of a managed non-HTTP dependency, see [containers](https://github.com/Luqueee/tinfra/tree/main/examples/containers).
