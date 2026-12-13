# Announce the stable 0.1.0 release

`0.1.0` is on npm with the `latest` tag. Replace the alpha install instructions in the README, the CLI README, the landing page and the generated `llms.txt` summary with the plain commands. No behavior changes.

## Phase 1 — Update status text

- [x] Update the README, the CLI README, the landing status block and the `llms.txt` summary.
- [x] Build the site and run the documentation checks.

The website build, `tsc --noEmit`, formatting, lint and `check:specs` passed locally on #164, and all its CI jobs passed. The deployed landing page and `llms.txt` showed the new text.
