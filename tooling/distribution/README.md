# Distribution tooling

Build and consumer checks for the Phase 0 packages. Run `bun run build` to generate JavaScript and declarations, and `bun run test:distribution` to pack the packages and check an isolated Node and TypeScript consumer. Workspace manifests and the architecture registry must agree on packages, dependencies, and public entries; builds follow dependency order and produce each approved entry. The build turns extensionless TypeScript source imports into Node-compatible ESM and declarations; package exports point to built artifacts rather than private sources. Clean-consumer verification is required before claiming runtime support.

`bun run build` reuses TypeScript's incremental state and re-bundles only packages with changed sources. A change to the set of sources or artifacts, the build configuration, or the toolchain starts a clean build. To force a clean build, run `bun run build:clean`; `test:distribution` always does this before packing.

`bun run check:api` rebuilds declarations before comparing every workspace public entry's declaration report with its versioned baseline. Reports list what each entry exports, plus the package-local declarations those exports refer to (under "Referenced, not exported"); helpers no export reaches are left out. They are not proof of semantic compatibility. Declarations owned by other packages are shown as re-exports, not expanded. Missing, changed, and obsolete reports fail the check. Distribution smoke checks require the installed TypeScript and runtime consumers to cover every public export and entry.

To propose a change, run `bun run propose:api <new-directory>`; it rebuilds declarations first. The command creates a separate directory and never overwrites baselines. Compare the candidate files with the existing `etc/*.api.md` reports, update the baselines deliberately, and request maintainer review. The initial reports were approved by the maintainer.

## First experimental release

Review `.changeset/first-alpha.md` before releasing. The **Release alpha** workflow applies that Changeset in prerelease mode on a disposable checkout, tests the packed packages, and uploads the exact tarballs with `SHA256SUMS`, `SOURCE_COMMIT`, and the generated changelog. It has no publishing credentials and does not write to npm. `bun run test:distribution <directory>` also retains the tested archives locally.

After review and merge, run **Release alpha** on `main`. Use only the artifacts from that run, verify the checksums, and smoke-test the retained Darwin arm64 analyzer on an Apple Silicon Mac. Record the source commit and approved changelog with `v0.1.0-alpha.0`. Publish only with separate authorization: public access, `alpha` dist-tag, native binaries before their dependents, and the CLI last. The workflow does not claim the unscoped `luqu` name or verify publishing access.
