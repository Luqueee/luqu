# Announce the published alpha

`0.1.0-alpha.0` is on npm under the `alpha` tag. Replace the "not published yet" wording in the README, the CLI README and the website with how to install it. No behavior changes.

## Phase 1 — Update status text

- [x] Update the README, the CLI README, the landing status block and the generated `llms.txt` summary.
- [x] Build the site and run the documentation checks.

The website build, `tsc --noEmit`, formatting, lint and `check:specs` passed locally on #160, and its CI jobs passed after rerunning three unrelated flaky jobs. The deployed landing page and `llms.txt` showed the new text.
