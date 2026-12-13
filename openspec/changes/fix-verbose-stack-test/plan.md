# Fix the --verbose stack test

`adds the stack with --verbose, in any position` failed at random in CI. It runs `introspect db`, whose error comes from the config bundler. Under Bun that error sometimes has no stack frames, so the output ends with a blank line and the `at` assertion fails. Assert on an error created by the CLI's own code instead. No product behavior changes.

## Phase 1 — Use a deterministic error

- [x] Run `clean extra --verbose` (a usage error with frames) in both argument positions.
- [x] Run the test file three times under Bun, as CI does.
