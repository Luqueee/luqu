# Plan

## Scope and decisions

Values were cleaned up only through `[Symbol.asyncDispose]` or `[Symbol.dispose]` on the value itself, which forced boilerplate (a wrapper object with a symbol key) for plain values such as a directory path. `Tinfra.value` gains a `dispose` option instead of a `{ create, dispose }` rewrite: the factory stays the second argument, so no existing use changes.

- Public API change (approved): `ValueOptions` gains `dispose?` and a `Value` type parameter inferred from the factory.
- `dispose` wins over the value's own disposal method; `with` drops it when it redefines the value.
- Also rewritten: the `object` example, to show why values exist (a scratch directory per test, an expensive `admin` once per worker).

## Phase 1: Add the dispose option

**Contracts:** `ValueOptions<Kind, Needs, Value>.dispose?: (value: Value) => void | Promise<void>`.

**Tests:** `packages/tinfra/test/environment/scopes.test.ts` (dispose wins and runs once; `with` drops it); the `object` example through `tests/projects/examples`.

- [x] 1.1 Add `dispose` to `ValueOptions`, `ValueEntry`, `value` and the scope teardown.
- [x] 1.2 Test dispose precedence and the `with` case.
- [x] 1.3 Rewrite the `object` example and its README.
- [x] 1.4 Update the API report and run `bun run verify:fast`.
