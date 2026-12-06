# Public npx command and runnable demo

Keep the library lightweight: `luqu` owns the executable, while npm resolves the matching CLI implementation only when the executable runs. The demo uses the existing local-project declaration and test paths. It refuses an occupied output path and leaves the generated files available for inspection.

## Phase 1 — Run Luqu by package name

- [x] Move the public executable without adding a facade-to-CLI dependency.
- [x] Create and test the demo through the existing `add` and Node runner, preserving occupied paths.
- [x] Verify the actual packed packages with npm in a clean consumer and replace the README tutorial with the one-command entry.

Verify with distribution smoke checks, the focused CLI tests, and an isolated npm registry serving the packed artifacts. Do not publish from this change.
