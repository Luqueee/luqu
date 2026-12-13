# Add a stable release channel

The release producer only builds `0.1.0-alpha.0`. Add a `stable` channel to **Release alpha** that applies the same Changeset without prerelease mode and builds `0.1.0`. The publish workflow and its verifier already accept a stable version with the `latest` tag. No package behavior changes.

## Phase 1 — Produce 0.1.0

- [x] Add a `channel` input (`alpha` or `stable`) to the workflow; the pull request path keeps `alpha`.
- [x] Make the demo smoke use the `latest` tag for stable versions and `alpha` for prereleases.
- [x] Rename the Changeset to `first-release.md` and drop the alpha-only wording from the changelog text.
- [x] Check locally that `changeset version` sets all four fixed packages to `0.1.0`.
- [x] Run the workflow with the `stable` channel on `main` and publish with the existing reviewed process.

`0.1.0` was built by the `stable` channel run on `dba2159`, published through the reviewed workflow with the `latest` tag, and recorded as release `v0.1.0`.
