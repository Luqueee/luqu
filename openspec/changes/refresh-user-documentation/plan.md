# Plan

## Scope and decisions

Refresh user-facing documentation, especially the root README, against the implemented CLI and package exports. Show npm/npx and equivalent package-manager workflows without implying that the unpublished alpha can already be installed. No behavior, public API or package boundary changes; `skip_specs: true`. Relevant requirements: package distribution, local projects and the product specification §§4 and 21. The current consolidation change supersedes outdated package-split language in the canonical distribution specification pending its separate review and sync.

## Phase 1: Clear user onboarding

**Contracts:** No public API changes.

**Tests:** Check commands and examples against local builds, run the applicable documentation checks, and record any checks requiring publication.

- [x] 1.1 Update the root README and directly affected package documentation with accurate installation, executable commands, scripts, examples and links.
- [x] 1.2 Verify the documented workflows and documentation checks without publishing.

The exact README configuration and test snippets passed through the documented npm test script against a local service and built CLI. The repository's `example:node-test` and `example:http` passed. Registry installation and on-demand `npx` resolution cannot be exercised for the unpublished alpha; no release was attempted.
