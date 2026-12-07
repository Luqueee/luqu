# @luqu/clients

`@luqu/clients` provides scoped unary clients. `grpcJs` binds generated Protobuf-ES method descriptors to a native gRPC channel. Choose TLS or insecure transport explicitly, and dispose the client when its scope ends.

Generated Protobuf-ES files import `@bufbuild/protobuf` directly. Install `@bufbuild/protobuf` 2.10.2 alongside `@luqu/clients` in the project consuming generated clients.

Unary methods expose `call` for successful responses and `result` for status, headers, trailers and decoded data or a decoding or transport error. Metadata values are strings or byte arrays. Calls accept metadata, cancellation and a deadline timeout; retries are disabled. The channel limits request and response messages to 4 MiB.

HTTP CONNECT proxies were verified on Node.js 25.9.0 and Bun 1.4.2. Bun 1.3.14 cannot use a gRPC HTTP proxy because its `node:http` implementation does not support CONNECT; direct connections are unaffected.
