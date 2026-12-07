# 0001 — Engineering foundation

Status: Accepted by the maintainer, with the repository protection deviation below.

## Context

Phase 0 of the specification selects Bun workspaces, Effect 4, explicit ESM boundaries, strict architecture checks, Oxlint and Oxfmt. The repository has no established toolchain or published compatibility matrix.

## Decision

Use Bun 1.3.14 and isolated workspace installs with a committed lockfile; TypeScript 6.0.3 with ESNext and Bundler resolution, extensionless relative TypeScript imports and strict checks; Effect 4.2.0; Vitest 5.1.2 and matching `@effect/vitest` 4.2.0; Oxlint 1.96.0 with oxlint-tsgolint 7.0.2009; Oxfmt 0.81.0; and Standard Schema 1.1.0 where required. Pin direct versions exactly. Follow the dependency matrix, named barrel and naming rules in the specification, with a deny-by-default canonical registry and no self-approved exceptions. Extensionless source overrides the earlier NodeNext/`.js` proposal; distribution must separately produce and verify Node-compatible ESM and declarations. TypeScript 7.0.2 does not expose the compiler API required by the architecture checker in this environment, so 6.0.3 is used instead.

## Alternatives and consequences

Bun Test would reduce tooling but diverges from the proposed Vitest/Effect integration without demonstrated incompatibility. CommonJS and additional runtimes are not promised without consumer tests. Exact pins improve reproducibility but require deliberate upgrades. Strong architecture checks require maintained fixtures and protected review; a local checker cannot enforce branch protection against its own modification.

## Open review and validation

The maintainer approved the initial public APIs and package boundaries. The test and distribution checks validate the toolchain only on the environments actually exercised; a broader runtime support matrix, package ownership and license remain open. No release is authorized by this decision.

## Maintainer-approved repository protection deviation

The maintainer requested removal of GitHub branch protection while they are the sole contributor. This conflicts with the protected-review requirement in specification §19.4 and the Phase 0 gate in §23. CI still runs on pull requests and pushes to `main`, but its checks and CODEOWNERS review are not enforced by GitHub. A contributor with write access can change policy or merge failing code without review.

Revisit branch protection when independent review is practical. The maintainer subsequently approved the other decisions in this ADR and the initial public APIs and package boundaries. The protected-review gate remains unmet.

## Maintainer-approved Bun amendment

The maintainer approved upgrading the pinned Bun version from 1.3.14 to 1.4.2. The original decision above records the version selected at the time.
