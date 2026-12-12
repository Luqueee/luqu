# Plan

## Scope and decisions

Add a manually dispatched CI publication path for reviewed artifacts without changing package APIs or creating credentials or remote infrastructure. Only a successful official main-branch Release alpha run is eligible. The existing producer currently creates only `0.1.0-alpha.0`.

## Phase 1: Publish reviewed archives

**Contracts:** A human configures npm trusted publishers and the existing reviewer-protected `npm-publish` environment. Publication uses exact checked archives, in dependency order, and stops on failure.

**Tests:** Exercise artifact verification using locally generated archives, including checksum tampering, internal dependencies, package identity and prerelease tags. Review workflow permissions and source-run checks.

- [x] 1.1 Add manual workflow, source-run and environment checks, and exact artifact verification.
- [x] 1.2 Document preparation, limitations and partial-publication recovery; add focused verifier tests.
- [x] 1.3 Run focused verifier tests and `bun run check:specs`; review the workflow before any authorized publication.

The verifier tests and the six retained first-alpha artifacts passed. `bun run verify:fast` passed with 1,084 unit tests. Trusted publishing and protected-environment approval were not exercised: they require human configuration and a subsequent authorized publication.
