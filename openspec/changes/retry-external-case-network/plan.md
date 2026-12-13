# Retry the network steps of external cases

The `externalGrpcHealth` case failed in its `clone` phase on a shared runner while the code was unchanged. Both the dependency install and the `git fetch` of the external repository reach the network from inside the container. Retry each of them up to three times with a growing pause, and use the same helper for the container removal. No product behavior changes.

## Phase 1 — Retry network steps

- [x] Add a `retry` helper and `executeRetrying` to the external runner, with unit tests.
- [x] Use it for the dependency install, the commit fetch and the container removal.
- [ ] Watch the external cases over several CI runs.
