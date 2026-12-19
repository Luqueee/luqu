# Versioning policy

Every changeset so far asked for `minor`, also for compatible additions, so a version number did not say whether it could break code (0.3.0 added features and changed `keys` in the same bump). Policy, docs and CI only; no package behavior changes.

## Phase 1 — Write the 0.x rule and check it against the API reports

- [x] The specification (§21) and the distribution README state the rule: before 1.0 a breaking change bumps the minor and a fix or compatible addition the patch; from 1.0, plain SemVer.
- [x] `breaking-bump.sh` reads the diff of `etc/*.api.md` and changesets: a report that loses a declaration line (doc comments do not count) needs a changeset with a breaking bump (minor or major before 1.0, major after). Tests cover each case.
- [x] The **Changeset** workflow runs the base version of the rule; the `compatible-api` label skips it when the maintainer judges the change compatible.
- [ ] After merge: create the `compatible-api` label.

## Open questions

- A behaviour change with the same signature is not detected; the author still chooses the bump.
- Canary releases from `main`, deprecation before removal and the criteria for 1.0 are separate decisions.
