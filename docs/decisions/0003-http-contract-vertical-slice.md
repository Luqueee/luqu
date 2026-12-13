# ADR 0003: HTTP contract vertical slice

Status: accepted architectural direction; public APIs and the implementation remain subject to review.

## Decision

The optional `@tinfra/compiler` workspace imports local OpenAPI 3.1 contracts and generates artifacts. It depends on `@tinfra/contracts`, not on `@tinfra/http` or a runtime package. `@tinfra/contracts` owns the minimal versioned portable HTTP representation and executable contract types. `@tinfra/http` owns shared HTTP execution. Generated consumer code may use public HTTP entry points and validation artifacts; manual contracts and raw HTTP do not require the compiler. Existing user test runners execute tests.

The initial implementation is limited to a closed-world GET slice. Unsupported operations and schema semantics must fail with actionable diagnostics rather than be silently omitted. Local references are restricted to explicitly authorized roots; remote references are disabled. Portable schema identities combine stable source identity with JSON Pointer, and retain source provenance and recursive reference edges. Wire validation is separate from application transformations. No automatic coercion, defaults or property removal is permitted.

Generated facades expose convenience, status-aware result and raw evidence modes over the same HTTP engine. Generated output is deterministic and owned through a manifest; drift checks must not mutate it. Artifacts are committed by default. Local multi-file references, recursion, invalid requests and invalid responses are required in the vertical slice. Broader Phase 1 support remains out of scope until this slice is reviewed.

The scaffold preview proposed the compiler package path and public root entry. Exact dependencies, schema coverage, response semantics, safe artifact ownership, resource limits and generated output must be validated and reported with the slice. New API reports remain candidates for maintainer review; this ADR does not approve their baselines.

The maintainer approved a declaration-only patch for the generator's transitive `@apidevtools/json-schema-ref-parser@11.9.3`. Its emitted default generic type is incompatible with `exactOptionalPropertyTypes`; the patch uses the existing `ParserOptions<S>` constraint as the default. It changes no runtime code and does not affect the separate resolver used by Swagger Parser. Bun 1.3.14 cannot scope a version override to the generator. Reassess and remove the patch when the dependency publishes compatible declarations or the generator can use a compatible resolver.
