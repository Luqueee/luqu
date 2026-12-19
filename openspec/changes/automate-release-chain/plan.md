# Automate the release chain

Releasing 0.3.0 showed two weak points of the manual process: nothing required a changeset, so #186 to #194 shipped without a changelog entry, and publication needed the run ID, source SHA and version of the stable build copied by hand. CI and tooling only; no package behavior changes.

## Phase 1 — Require changesets and chain the release workflows

- [x] `changeset-required.sh` classifies a pull request's changed paths: package changes outside READMEs and tests need an added or edited changeset; a release pull request (it deletes changesets) needs none. Tests cover each case.
- [x] The **Changeset** workflow runs the base version of the rule on every pull request event, including label changes; the `no-changeset` label skips it.
- [x] **Release chain**: a push to `main` that leaves an unpublished stable version in `packages/tinfra/package.json` dispatches **Release alpha** with the `stable` channel; a successful dispatched stable run on `main` dispatches **Publish reviewed artifacts** with its run ID, source SHA, version and `latest`. The `npm-publish` approval and the publish preflight are unchanged; alpha builds stay manual.
- [x] Distribution and architecture READMEs describe the flow.
- [ ] After merge: create the `no-changeset` label, and see the chain run on the next release.

## Open questions

- Making **Changeset** a required check needs branch protection, which only the maintainer can configure.
- Tagging the release and creating its GitHub release after publication is not automated yet (0.2.0 and 0.3.0 have none).
