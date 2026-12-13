# Stabilize intermittent CI tests

Four tests failed at random on shared runners and passed on rerun. Give them realistic limits instead of rerunning jobs. No product behavior changes.

## Phase 1 — Relax timing limits

- [x] Give the CLI tests that run the CLI and generate artifacts a 30 s limit instead of 5 s (`web`, `web/bindings`, `bin`).
- [x] Let the Puppeteer redirect test wait 20 s for observed requests, within its 30 s limit.
- [x] Retry removal of the external case container three times with a 60 s limit each, instead of failing once after 15 s.
- [x] Confirm several consecutive green CI runs.

After the changes, five consecutive CI runs passed on the first attempt: pull requests #162, #163 and #164 and the pushes to `main` between them. One more test, the `--verbose` stack assertion, was fixed separately in #162.
