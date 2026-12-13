# Add package metadata for the first npm release

npm provenance requires each package to declare the repository that builds it. Add the repository, homepage, bugs URL and a short description to the four workspace packages and to the generated Go analyzer packages. No behavior or public API changes.

## Phase 1 — Declare metadata

- [x] Add `repository` (with `directory`), `homepage`, `bugs` and `description` to the published packages and the platform tarballs.
- [ ] Verify the distribution tests and the release package set.
