# Add package metadata for the first npm release

npm provenance requires each package to declare the repository that builds it. Add the repository, homepage, bugs URL and a short description to the four workspace packages and to the generated Go analyzer packages. No behavior or public API changes.

## Phase 1 — Declare metadata

- [x] Add `repository` (with `directory`), `homepage`, `bugs` and `description` to the published packages and the platform tarballs.
- [x] Verify the distribution tests and the release package set.

The distribution and alpha-artifacts CI jobs passed on #159, and the six packages were later built and published with provenance (`0.1.0-alpha.0` and `0.1.0`).
