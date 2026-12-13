# Multiprotocol integration

## Scope and decisions

Exercise the existing pinned grpc-go health fixture together with a Node HTTP service in one TypeScript test. This is test-only and changes no public behavior or API; no delta specification is needed.

## Phase 1: Integration

- [x] Drive both real services with Tinfra clients and assert their responses.
- [x] Check process termination and gRPC client disposal after success and failure.
- [x] Verify `bun run test:external -- externalGrpcHealth` and `bun run check:specs`.

The external case passed in Docker with Bun 1.4.2, Node 24.21.0 and Go 1.26.0, using grpc-go commit `b4dc263cb692d1951a1842cc877d913d30de0559`. Both processes and the gRPC client were checked after successful execution and an intentional failure.

## Phase 2: Automatic CI

- [x] Add the gRPC health external case to the full integration job, with analyzer module cache provisioning.
- [x] Verify a full-scope PR CI run executes and passes the case within the integration job's timeout, and verify the external case locally with a cold Go module cache.

PR #123 passed the integration job with restored Go and Bun caches. The analyzer module download and external case also passed locally with an initially empty Go module cache; a cold-cache GitHub CI run was not verified.

Full-scope pull requests, pushes to `main`, and scheduled runs execute the case; docs-only changes retain the existing reduced scope. The other external cases remain in the manually dispatched workflow. The case requires Docker and public access to the pinned images, upstream repository and Go module proxy; it does not require secrets or Kena access.
