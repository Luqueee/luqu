# Public npx command and runnable demo

Keep the library lightweight: `tinfra` owns the executable, while the initiating package manager resolves the matching CLI on demand. The demo declares a small Node service and uses the existing test runner. It refuses an occupied output path and leaves the generated files available for inspection.

## Phase 1 — Run Tinfra by package name

- [x] Move the public executable without adding a facade-to-CLI dependency.
- [x] Preserve the initiating manager for CLI resolution and demo installation; run the demo through the Node runner without overwriting existing paths.
- [x] Verify the actual packed packages with `npx`, `pnpm dlx` and `bunx` in clean consumers.

Verify with distribution smoke checks, the focused CLI tests, and an isolated registry serving the packed artifacts. Do not publish from this change.
