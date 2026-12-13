# 0008 — Shared discovery core

Status: accepted by the maintainer.

## Decision

The Express, Fastify and Fiber adapters repeated selection validation, route-pattern handling, contract assembly and the cache source-tree digest. The shared parts are extracted without touching the evidence engines (Express handler analysis, Fastify schema reading, the Go analyzer).

Package profiles decide where each piece lives: `@tinfra/discovery` is `foundation` (no dependencies, so no portable contract types) and adapters may depend only on foundation and contracts packages.

1. **`@tinfra/discovery/route`** (pure): `parseRoutePattern(pattern, { trailingSlash? })` accepts literal segments and `:name` parameters and returns `{ params, template }` (`/users/:id` becomes `/users/{id}`), or `undefined` for anything else.
2. **`@tinfra/discovery/selection`** (pure): `httpMethods`, `DiscoveryMethod`, `OperationSelection` and `validateSelections` (identifier-shaped, non-reserved, unique ids; unique method and path pairs).
3. **`@tinfra/discovery/fingerprint`** (node only): `sha256` and `treeDigest(path, { sourceFilter?, inspectSource? })`, the digest the three adapters computed separately. Each adapter keeps its own source filter and its own `inspectSource` rejection rule, so digests and rejections are unchanged.
4. **`@tinfra/contracts/assembly`** (pure): `assembleHttpContract` builds the `PortableHttpContract` from neutral `DiscoveredOperation`s, and `validateHttpOperations(operations, { strict? })` checks the invariants of any portable operation list: unique operation ids, well-formed paths, valid and unique parameters (header names case-insensitive), `{name}` placeholders matching the required path parameters in any order, no body on GET (nor DELETE when strict), unique response statuses with at least one 2xx. `strict` (default) is the ADR 0006 rule set, statuses 200 to 599; `strict: false` also accepts the 1xx statuses and DELETE bodies that importers may emit. The assembler validates what it assembles with the strict rules, and `@tinfra/codegen` validates incoming contracts with the same function (`strict` only for project clients). Failures are `ContractAssemblyError`s naming the operation; each adapter rethrows its own error type with the same message. Adapters keep their own pointer naming, so contract ids do not change.

## Consequences

Deliberate tightenings: Fiber rejects 1xx response statuses (the client binder already did); duplicate schema ids always fail; Express validates its operation id like the other adapters and rejects repeated parameter names in any registered route, not only the selected one.

A third-party adapter can emit `DiscoveredOperation`s instead of assembling a portable contract by hand. `decodeContract` in `@tinfra/codegen` keeps only what is specific to generation (identifier and reserved operation ids, the project path grammar, schema references, parameter schema shapes). Contracts that reach codegen now fail with `ContractAssemblyError` messages for the shared invariants, and the assembler also rejects header names that differ only by case, invalid parameter names and serialization outside query parameters, which codegen already rejected. Moving the same cache digest into other languages' adapters is out of scope.
