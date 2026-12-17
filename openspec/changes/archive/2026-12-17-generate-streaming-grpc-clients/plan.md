# Generate streaming gRPC clients

`generateClients` throws on any descriptor method that is not unary, although the runtime client already binds client-, server- and bidirectional-streaming methods (ADR 0019). Generated bindings use the same `transport.bind(...)` for every method kind, and importing a descriptor set no longer rejects a selected streaming method. `methods` stays a validation-only selection. Unsupported message features and unknown method names are still rejected.

## Phase 1 — Accept streaming methods

- [x] Stop rejecting a selected streaming method in the descriptor importer's selection check.
- [x] Generate a `transport.bind` entry for every method kind in generated clients.
- [x] Replace the tests that pin the old rejection.

## Phase 2 — Prove it

- [x] Add a descriptor set with unary, server-, client- and bidirectional-streaming methods and test generation and drift checks.
- [x] Add a type check showing the generated client exposes `open()` for streaming methods and `call()` for unary ones.

## Phase 3 — Document

- [x] Update the RPC and generation guides and README.
- [x] Run `bun run verify:fast`, `bun run check:specs` and `bun run build`.
