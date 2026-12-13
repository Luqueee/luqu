# Effect compiler migration: implementation evidence

Status: maintainer approved the migration and candidate public API baselines. Architectural direction is recorded in ADR 0005.

## Implemented boundaries

- `tinfra/contracts` owns the minimal `PortableContract` envelope and separate HTTP and JSON Schema representations. The v1 HTTP wire representation remains unchanged.
- `tinfra/sources` separates document loading, importer and generator contracts, OpenAPI interpretation, JSON Schema processing, HTTP generation, compilation, and artifact management. JSON Schema keywords are maintained in one module.
- Typed composition preserves concrete options, contract, failure, and Effect requirement types. A test-only importer and an in-memory document Layer exercise replacement without a global registry.
- Artifact planning is separate from writing and drift checking. Filesystem operations are composed with Effect; invalid paths and manifests owned by a different generator are rejected, and modified owned files are not overwritten.
- `DocumentService` and `DocumentLive` provide the controlled document session. Public functions remain Promise-based. The current importer and generator wrap existing Promise implementations; those operations do not support cooperative interruption. The cancellation test establishes interruption and cleanup only for a cooperative test importer.
- Declared HTTP operations use an Effect workflow behind a single Promise boundary. Raw `get` still calls Fetch directly; transport and schema errors retain their identity and request signals are forwarded.
- Nested module ownership, declared Effect execution boundaries, selected direct I/O in modules declared pure, and direct Effect leakage through named public re-exports have validator checks and regression tests. Static checks do not prove transitive purity or detect every inferred type, computed access, dynamic import, reassigned or shadowed alias.

## Validation

After the artifact and HTTP migrations: `format:check`, `check:architecture`, `lint`, `typecheck`, `test:unit` (28 files, 117 tests), and `test:distribution` passed. The distribution smoke test packs workspace packages, installs a clean consumer, exercises Node and Bun and type-checks its consumer. Generated TypeScript is bundled before execution; direct Node loading of extensionless generated TypeScript was not tested. Go conformance tests exercised a generated facade against the independent producer.

The maintainer approved the candidate reports in `docs/engineering/effect-compiler-api-candidate/` and they were applied to the package baselines. After acceptance, `bun install --frozen-lockfile`, `bun run verify:fast` (including `check:api`), and `bun run test:distribution` passed. The `core` declaration paths reflect the earlier structural migration; contracts also add the portable envelope and schema ownership. HTTP and compiler reports include the preserved Phase 1 work.

## Bounded measurement

One local, non-statistical run on Bun 1.3.14 imported a synthetic OpenAPI document containing ten GET operations with empty successful responses in 9.02 ms and generated 21 artifacts totaling 11,566 bytes in 6.88 ms. One thousand `Effect.runPromise(Effect.succeed(...))` calls took 0.90 ms in the same process; resident memory at the end was 119,603,200 bytes. This is not a peak-memory measurement or a comparison with the previous implementation. The current slice limits contracts to 20 operations, so 100, 1,000 and 10,000-operation measurements are not representative or available without changing that scope.

To reproduce, create a temporary JSON document with OpenAPI 3.1, ten distinct GET paths, unique operation IDs and an empty `200` response; time `importOpenApi(path, { roots: [root] })` and then `generateClient(contract)` using `performance.now()`, report generated file count and UTF-8 bytes, and remove the temporary directory. Timing excludes process startup and document creation.

In another single Bun run, 1,000 raw HTTP calls with an in-memory stub fetch took 0.48 ms directly and 2.44 ms when each call was wrapped in `Effect.tryPromise` and `Effect.runPromise`. This measures a per-call runner, not a migrated execution pipeline or real network latency. Reproduce with `http.client({ baseUrl: 'http://example.test', fetch: async () => new Response('ok') })`, warm up 100 `client.get('/x')` calls, then time each loop separately with `performance.now()`.

In a separate Bun 1.3.14 run after the HTTP migration, 1,000 declared operations using an in-memory fetch and response schema took 15.38 ms after 100 warmup calls. One cold Node 25.2.1 import of `tinfra/http` took 82.78 ms with 94,961,664 bytes resident afterward. These are single samples, not a before/after comparison.

## Remaining work and limitations

- Raw HTTP `get` remains a direct Fetch operation. Artifact Promise APIs do not expose cancellation; their underlying Node filesystem operations are not abortable here. Temporary-file finalizers are registered after exclusive creation, but interruption cleanup cannot be exercised through the public Promise API; simultaneous operation and cleanup failures may be combined. The stubbed per-call measurement above is not a migrated declared-operation startup comparison.
- `Documents` and JSON Schema normalization remain Promise-based internally; wrapping them does not cancel synchronous or non-interruptible work. Artifact writes have filesystem time-of-check/time-of-use exposure and are not atomic as a whole plan.
- The registry conservatively authorizes all target package modules for a package-root import. It does not establish transitive purity, plugin sandboxing or complete prevention of Effect leaks in public declarations.
- Dynamic plugin compatibility, additional OpenAPI features, large-contract benchmarks, and the complete Phase 1 product remain outside this implemented slice. No runtime registry is claimed to preserve compile-time relationships.
- The approved baselines have been applied. No commit, merge or publication was performed by this migration.
