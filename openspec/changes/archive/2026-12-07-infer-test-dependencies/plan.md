# Infer test dependencies

Add opt-in static inference to the CLI without bringing a source parser into `tinfra`. Keep explicit `needs` and `--only` available. Provide on-demand bindings for tests running without the managed CLI. This changes runner declarations, not the explicit `ref` and `needs` dependencies of resources and value factories (ADR 0012).

## Implementation

- [x] Add `testing({ inferNeeds: true })` and the typed callback form. Apply TypeScript AST analysis and instrumentation to the selected runner files before the shared host is acquired. Diagnose forms whose dependencies cannot be determined instead of silently hosting everything.
- [x] Implement standalone `use(name)` and `use(names)` with typed tuples, shared dependency reuse, and test-owned cleanup.
- [x] Cover inference, aliasing, unsupported patterns, selection, opt-out, tuple types and cleanup. Exercise both APIs with the Go checkout and a real PostgreSQL container. Update the public API report, run `verify:checks` and the affected test suites.
