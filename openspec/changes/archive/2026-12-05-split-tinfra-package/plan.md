# Plan

## Diagnosis

`tinfra` is four things in one package (`packages/tinfra/src`): the library (`environment/`), the command (`cli/`, `config/`), the typed-client runtime (`client-manifest/`) and two runner integrations (`vitest/`, `node-test/`). It has 14 dependencies, including `vite`, `vitest`, the Go and TypeScript analyzers, the generator and the Compose importer, although a project that only declares an environment needs `effect` and the runtime. The coupling that forces this is small:

- `environment/` imports `config/` for one type, `ServiceSource`, which in turn imports the configuration types of every discovery package (`config/model.ts`).
- `cli/` imports `environment/`, never the reverse.
- `vitest/` and `node-test/` import only `environment/` and their runner.

## Target

```text
tinfra             library: environment/, client-manifest/, empty TinfraSources
                 deps: effect, @tinfra/runtime, @tinfra/contracts, @tinfra/http, ajv, @standard-schema/spec
                 optional peers: vitest (for tinfra/vitest)
@tinfra/cli        bin `tinfra`: generate, introspect, compose, test
                 deps: tinfra, vite, consola, @tinfra/discovery(-go|-ts), @tinfra/codegen, @tinfra/compose
                 optional peer: vitest
```

The runner integrations stay as subpaths of `tinfra` (`tinfra/vitest`, `tinfra/node-test`): about 40 lines each, with the runner as an optional peer they pull nothing in, and a package apiece would cost a registration, an API report and a version for no benefit. They become packages of their own if more runners appear.

Inside `tinfra`, the directories follow a dependency order, so no module depends on one above it and the directory limits (10 entries, 250 lines) stop forcing homeless helpers:

```text
packages/tinfra/src/
  index.ts                     the public barrel
  environment/
    index.ts  tinfra.ts  model.ts  bindings.ts      the object and its public types
    core/                      the parts, in dependency order (each one a registered module)
      lifetime/                Lifetime, own, closeLifetime, attempt/run, disposeOf     (leaf)
      state/                   entries, check, environment(), closure, binding settings
      hosting/                 acquire, attach, Host, startScopes                       (runtime only)
      isolation/               which scope forks, the fork itself, keep or remove       (lifetime)
      scopes/                  Open, openSession, openChild, values                     (all of the above)
    clients/  introspect/  runner/                the integrations around the core
  client-manifest/
  vitest/  node-test/
packages/cli/src/
  index.ts  bin.ts
  commands/                    generate, test, introspect, compose
  report/                      the logger and the list of kept databases
  config/                      loading the project's config and its source adapters
```

### File layout

```text
packages/tinfra/src/
  index.ts
  config/        source.ts index.ts                   TinfraSources (empty) and ServiceSource
  client-manifest/  vitest/  node-test/               unchanged
  environment/
    index.ts  tinfra.ts                                 the Root class
    types/       bindings.ts model.ts runner.ts index.ts        leaf: public types only
    core/
      lifetime/  lifetime.ts effect.ts dispose.ts index.ts
      state/     entries.ts settings.ts declare.ts environment.ts closure.ts index.ts
      hosting/   acquire.ts attach.ts scopes.ts index.ts
      isolation/ fork.ts settle.ts index.ts
      scopes/    open.ts session.ts child.ts values.ts index.ts
    clients/  introspect/  runner/                    the integrations around the core
packages/cli/src/
  index.ts  bin.ts
  commands/  generate.ts test.ts introspect.ts compose.ts parse.ts index.ts
  report/    log.ts kept.ts index.ts
  project/   load.ts prepare.ts openapi.ts cache/
```

Where today's files go: `bindings.ts`, `model.ts` and the types of `runner.ts` to `types/`; `createTest` and `runScoped` to `runner/create.ts`; `Lifetime`, `own`, `closeLifetime`, `attempt`, `run`, `SessionError` and `disposeOf` to `core/lifetime/`; `acquire`, `attach`, `openScopes`, `startScopes` to `core/hosting/`; `state.ts` split into entries, settings, declaration, environment and closure under `core/state/`; `forksHere`, `fork`, `settle` to `core/isolation/`; `scope.ts` split into `Open`/`assemble`, `openSession`, `openChild` and the value builders under `core/scopes/`. Dependency order, so nothing imports from a layer above it:

```text
types <- lifetime <- hosting
types <- state
lifetime <- isolation <- scopes <- (state, hosting)
clients, introspect: leaves;  tinfra.ts and runner/ use all of them
```

`types/` is a leaf because every core module imports the public types: they cannot stay in the parent directory without a module cycle. Names are kebab-case and avoid the forbidden catch-all directory names; the deepest path is `environment/core/lifetime` (depth 3 of 4).

Code that changes for a user:

```jsonc
// package.json of a project
{
  "devDependencies": { "tinfra": "...", "@tinfra/cli": "...", "@tinfra/vitest": "..." },
}
```

```ts
// tinfra.config.ts: unchanged
import { tinfra } from 'tinfra';
export default tinfra.use(docker()).bind('db', postgres());

// test.ts: only the import moves
import { vitest } from '@tinfra/vitest'; // was 'tinfra/vitest'
export const test = lq.test(vitest);
```

```ts
// tinfra: packages/tinfra/src/config/model.ts — open, empty
export interface TinfraSources {}
export type ServiceSource = {
  readonly [K in keyof TinfraSources]: { readonly kind: K } & TinfraSources[K];
}[keyof TinfraSources];

// @tinfra/discovery-ts: adds its kinds without tinfra depending on it
declare module 'tinfra' {
  interface TinfraSources {
    express: ExpressSourceConfig;
    fastify: FastifySourceConfig;
  }
}
```

```jsonc
// packages/cli/package.json (new)
{
  "name": "@tinfra/cli",
  "bin": { "tinfra": "./dist/bin.js" },
  "exports": { ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" } },
  "dependencies": {
    "tinfra": "workspace:*",
    "vite": "8.4.1",
    "consola": "3.4.2",
    "@tinfra/discovery": "workspace:*",
  },
  "peerDependencies": { "vitest": "^5.1.2" },
  "peerDependenciesMeta": { "vitest": { "optional": true } },
}
```

Decisions to approve:

1. **Two packages:** `tinfra` (library, with the runner subpaths) and `@tinfra/cli`. Alternative: four, with `@tinfra/vitest` and `@tinfra/node-test` apart.
2. **Module augmentation** for `TinfraSources`, so the library does not import discovery packages.
3. **`vitest` is an optional peer** of both, loaded only when used.
4. **Clean cut:** `tinfra/cli` disappears, with no alias or deprecation, because nobody uses the library yet. `tinfra/vitest` and `tinfra/node-test` stay.
5. **Internal organization (phase 0):** the `core/` layout above, with five new registered modules and no change of behavior. It is the part that costs the most registry review and what removes the current pain; it can also go first and alone.
6. **Registry and tooling:** new modules and the `@tinfra/cli` package in `tooling/policies/registry.json`, new API reports, distribution smoke tests and examples updated, with approval and the diff at each phase.

Risks: module augmentation depends on the declaration files being loaded (a project that imports a discovery package gets its kinds; one that does not, does not); the generated `.d.ts` of `tinfra` must not reference removed packages (checked by a distribution test); the registry rewrite is the largest single diff.

Phase 0 changes nothing observable; the public API reports must come out identical.

Out of scope: renaming `tinfra` itself, splitting `@tinfra/runtime` or `@tinfra/containers`, publishing.

## Phase 0: organize `tinfra` internally (no package change)

- [x] 0.1 `core/lifetime` and `core/hosting` (leaves): move `Lifetime`, `own`, `closeLifetime`, `attempt`, `run`, `disposeOf` and `acquire`, `attach`, `startScopes` out of `scope.ts` and `session.ts`.
- [x] 0.2 `core/state` and `core/isolation`: split `state.ts`; move `forksHere`, `fork`, `settle` out of `scope.ts` and `clients/lifecycle.ts`.
- [x] 0.3 `core/scopes` (and `core/index.ts`, a registered module because a module's parent directory must be registered); move `introspect` and `runner` helpers to their own homes; registry entries (approval) and identical API reports.

## Phase 1: decouple the types (no new package)

- [x] 1.1 The source shapes (`Express`, `Fastify`, `Fiber`, `Gin`) move to `@tinfra/discovery` (foundation, no dependencies) and the parser packages re-export them; `tinfra` imports types only from `@tinfra/discovery`. Module augmentation from the parser packages is not possible: they are `adapter` profile and cannot depend on `tinfra`. `TinfraSources` stays an interface that users extend.
- [x] 1.2 A distribution check that the declarations of `tinfra` reference no discovery package.

## Phase 2: the command

- [x] 2.1 `@tinfra/cli` with `bin` (in `commands/`), `commands/`, `report/` and `project/`; `vitest` as an optional peer, loaded with a dynamic import. `tinfra` becomes profile `facade`, and `facade` may depend on `adapter` (the only policy change, approved).
- [x] 2.2 `tinfra` drops `vite`, `vitest` (as a dependency), discovery, codegen, compose and consola.
- [x] 2.3 Examples, `tests/projects`, distribution smoke and docs updated; `verify:checks`, the examples and `test:distribution`.
