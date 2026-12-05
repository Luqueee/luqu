# Plan

## Diagnosis

`luqu` is four things in one package (`packages/luqu/src`): the library (`environment/`), the command (`cli/`, `config/`), the typed-client runtime (`client-manifest/`) and two runner integrations (`vitest/`, `node-test/`). It has 14 dependencies, including `vite`, `vitest`, the Go and TypeScript analyzers, the generator and the Compose importer, although a project that only declares an environment needs `effect` and the runtime. The coupling that forces this is small:

- `environment/` imports `config/` for one type, `ServiceSource`, which in turn imports the configuration types of every discovery package (`config/model.ts`).
- `cli/` imports `environment/`, never the reverse.
- `vitest/` and `node-test/` import only `environment/` and their runner.

## Target

```text
luqu             library: environment/, client-manifest/, empty LuquSources
                 deps: effect, @luqu/runtime, @luqu/contracts, @luqu/http, ajv, @standard-schema/spec
@luqu/cli        bin `luqu`: generate, introspect, compose, test
                 deps: luqu, vite, consola, @luqu/discovery(-go|-ts), @luqu/codegen, @luqu/compose
                 optional peer: vitest
@luqu/vitest     the Vitest runner         deps: luqu          optional peer: vitest
@luqu/node-test  the node:test runner      deps: luqu
```

Code that changes for a user:

```jsonc
// package.json of a project
{
  "devDependencies": { "luqu": "...", "@luqu/cli": "...", "@luqu/vitest": "..." },
}
```

```ts
// luqu.config.ts: unchanged
import { luqu } from 'luqu';
export default luqu.use(docker()).bind('db', postgres());

// test.ts: only the import moves
import { vitest } from '@luqu/vitest'; // was 'luqu/vitest'
export const test = lq.test(vitest);
```

```ts
// luqu: packages/luqu/src/config/model.ts — open, empty
export interface LuquSources {}
export type ServiceSource = {
  readonly [K in keyof LuquSources]: { readonly kind: K } & LuquSources[K];
}[keyof LuquSources];

// @luqu/discovery-ts: adds its kinds without luqu depending on it
declare module 'luqu' {
  interface LuquSources {
    express: ExpressSourceConfig;
    fastify: FastifySourceConfig;
  }
}
```

```jsonc
// packages/cli/package.json (new)
{
  "name": "@luqu/cli",
  "bin": { "luqu": "./dist/bin.js" },
  "exports": { ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" } },
  "dependencies": {
    "luqu": "workspace:*",
    "vite": "8.4.1",
    "consola": "3.4.2",
    "@luqu/discovery": "workspace:*",
  },
  "peerDependencies": { "vitest": "^5.1.2" },
  "peerDependenciesMeta": { "vitest": { "optional": true } },
}
```

Decisions to approve:

1. **Four packages** as above. Alternatives: keep `luqu/vitest` and `luqu/node-test` as subpaths (smaller change, `luqu` would still declare optional peers); or merge `@luqu/cli` with generation.
2. **Module augmentation** for `LuquSources`, so the library does not import discovery packages.
3. **`vitest` becomes an optional peer** of the CLI, loaded dynamically, like `node:test`.
4. **Clean cut:** `luqu/vitest`, `luqu/node-test` and `luqu/cli` disappear, with no alias or deprecation, because nobody uses the library yet.
5. **Registry and tooling:** new packages and modules in `tooling/policies/registry.json`, new API reports, distribution smoke tests and examples updated. These need approval at each phase, with the diff.

Risks: module augmentation depends on the declaration files being loaded (a project that imports a discovery package gets its kinds; one that does not, does not); the generated `.d.ts` of `luqu` must not reference removed packages (checked by a distribution test); the registry rewrite is the largest single diff.

Out of scope: renaming `luqu` itself, splitting `@luqu/runtime` or `@luqu/containers`, publishing.

## Phase 1: decouple the types (no new package)

- [ ] 1.1 `LuquSources` empty and extensible in `luqu`; discovery packages augment it; `luqu` stops importing them.
- [ ] 1.2 A distribution test that the declarations of `luqu` reference no discovery package.

## Phase 2: runner packages

- [ ] 2.1 `@luqu/vitest` and `@luqu/node-test` (registry, API reports, examples, tests, distribution).
- [ ] 2.2 `luqu` drops `vitest`/`node-test` subpaths.

## Phase 3: the command

- [ ] 3.1 `@luqu/cli` with `bin`, `cli/`, loading of the config and the generation commands; `vitest` as an optional peer.
- [ ] 3.2 `luqu` drops `vite`, `vitest`, discovery, codegen, compose and consola.
- [ ] 3.3 Examples, `tests/projects`, distribution smoke and docs updated; `verify:checks`, the examples and `test:distribution`.
