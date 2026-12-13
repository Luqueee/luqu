# 0010 — Resource runtime: graph, providers and container port

Status: proposed. The TypeScript below is a sketch: implementations may refine the types (no `any`, no casts) as long as the semantics hold.

Accepted when the maintainer approves the first implementing PR.

## Decision

Phase 2 (spec §7) is built in `@tinfra/runtime` as small modules with one-way dependencies. Everything is reachable from code first; the CLI and `tinfra test` only call it.

```
resources  (pure) model, symbolic references, provider port
graph      (pure) validation and ordering of a declared environment
execution         acquire, readiness, outputs, release; the only place with lifecycle effects
processes         today's local process runner, becomes a provider
containers        container port and conformance suite
docker            container adapter over the `docker` CLI
```

`graph` and `execution` depend on `resources`; `processes` and `containers` depend on `resources`/nothing respectively; `docker` depends on `containers`. A Testcontainers adapter, if wanted, is a separate package that must pass the same conformance suite; the core takes no dependency on it.

## Contract

```ts
/** What a test needs. The record key is the logical resource id. */
type Environment = Readonly<Record<string, Resource>>;

/** Declares one resource; `Outputs` is what other resources may reference. */
interface Resource<Outputs extends Record<string, string>, Config> {
  readonly kind: string;
  readonly provider: Provider<Config, Outputs>;
  readonly config: Config; // plain data, never contains a Ref
  readonly inputs: Readonly<Record<string, string | Ref>>; // the only place a Ref may appear
}

/** Symbolic, typed reference: `ref(db, 'url')`. Never stringified before the session resolves it. */
function ref<O extends Record<string, string>, K extends keyof O & string>(
  resource: Resource<O>,
  output: K,
): Ref<K>;

interface Provider<Config, Outputs> {
  readonly kind: string;
  readonly ownership: 'owned' | 'borrowed';
  /** Obtains the resource. The lease exists as soon as this resolves, even if readiness later fails. */
  /** `inputs` arrive with every Ref already resolved from the dependencies' outputs. */
  acquire(
    config: Config,
    inputs: Readonly<Record<string, string>>,
    context: AcquireContext,
  ): Promise<Lease<Outputs>>;
}

interface AcquireContext {
  readonly id: string;
  readonly session: string;
  readonly signal: AbortSignal;
}

interface Lease<Outputs> {
  readonly outputs: Outputs;
  /** Rejects if the resource dies while the session runs; the engine then fails `use` with it. */
  readonly failed?: Promise<never>;
  /** Resolves when usable; rejects on its own bounded deadline. */
  ready(options: { readonly signal: AbortSignal }): Promise<void>;
  /** Idempotent. Never called for `borrowed` providers. */
  release(options: { readonly signal: AbortSignal }): Promise<void>;
}

/** Pure: validates references and returns the ordering. Throws `CycleError` with the full path. */
function plan(environment: Environment): readonly (readonly string[])[]; // levels, declaration order inside a level

/** Runs `use` with every resource ready; always releases, even on failure or abort. */
function withSession<T>(
  environment: Environment,
  use: (session: Session) => Promise<T>,
  options?: SessionOptions,
): Promise<T>;
interface Session {
  readonly id: string;
  readonly outputs: Readonly<Record<string, Record<string, string>>>;
}
interface SessionOptions {
  readonly signal?: AbortSignal;
  readonly concurrency?: number /* default 4 */;
}
```

## Rules the engine guarantees

1. **Order.** A resource is acquired after every resource it references is ready; independent resources run in parallel up to `concurrency`. Release is the reverse: dependents before their dependencies.
2. **Cleanup first.** A lease is registered for release the moment `acquire` resolves. On any failure or abort the engine stops starting resources, waits for in-flight ones to settle, then releases everything acquired.
3. **Errors.** The first failure is the one rethrown (`ResourceError` with `id`, `phase: 'acquire' | 'ready' | 'release'` and `cause`). Release failures are collected in `cleanup` on that error and never replace it. If only release fails, that is the error.
4. **Deadlines and cancellation.** Every provider call receives the session signal; `ready` enforces its own timeout. Cancellation produces the same cleanup path.
5. **Ownership.** Owned resources carry a label with the session id (containers: `tinfra.session=<id>`) and cleanup checks the label, never a name. Borrowed resources are never released, reset or migrated.
6. **Secrets.** Outputs may hold secrets; `plan` and errors never contain resolved values.
7. **References.** A `Ref` may only appear in a resource's `inputs` (one level: name to literal or Ref), never in `config`; cycles and references to resources not in the environment or to outputs their provider does not declare fail in `plan` before anything starts (the error names the referrer, the input, the output and the referenced resource kind; a reference is by object identity, so an absent resource has no id to name). Derived values (a URL from host and port) are produced by the provider as an output, not by user expressions.

## Container port

```ts
interface ContainerSpec {
  readonly image: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly ports: readonly number[]; // container ports, published on random host ports
  readonly command?: readonly string[];
  readonly labels: Readonly<Record<string, string>>;
}
interface ContainerRuntime {
  run(spec: ContainerSpec, options: { readonly signal: AbortSignal }): Promise<RunningContainer>; // returns once created, not once ready
}
interface RunningContainer {
  readonly id: string;
  readonly host: string;
  readonly ports: Readonly<Record<number, number>>; // container port -> host port
  exec(
    command: readonly string[],
    options: { readonly signal: AbortSignal },
  ): Promise<{ exitCode: number; stdout: string }>;
  logs(): Promise<string>;
  remove(options: { readonly signal: AbortSignal }): Promise<void>; // idempotent; force-removes
}
```

`containers` also exports `runContainerConformance(runtime)`: the suite every adapter passes (random host ports, labels applied, `exec` exit codes, `remove` idempotent, cancellation during `run` leaves no container).

## Scope of the first slice

- Scope is one session per `tinfra test` project run, as today; `test`/`suite` scopes and per-test isolation (schema or database per test) come with the PostgreSQL resource, not before.
- `withEnvironment` was rewritten over `withSession` and a process provider, and later retired with the legacy project model (ADR 0012); no second runner stays behind.
- PostgreSQL, declared queries and the `use: ['api', 'db']` fixtures are the next slice and depend on this one.

## Deferred

Docker Compose, remote execution, resource locks and concurrency budgets per resource, Kubernetes, and any ORM-like inference.

## Amendment (2026-12-05) — references by binding

ADR 0012 introduces the `tinfra` object, where a resource is declared under a name (`bind('db', ...)`) and dependents refer to it as `ref(db, 'url')` inside the callback of another `bind`. That reference must survive a scoped redefinition of `db` (`tinfra.with({ db: ... })`), so:

- `Ref` has two forms: **by resource** (`ref(resource, output)`, as implemented; the low-level `withSession` and `plan` keep working with it) and **by binding** (the parameter of a `bind` callback is a typed handle carrying the binding name; `ref(handle, output)` records the name and the output).
- `plan` resolves a by-binding `Ref` against the keys of the environment it is given. The same validation applies: unknown binding, undeclared output and cycles fail before anything starts, and the error names the referrer, the input, the output and the binding.
- A by-binding `Ref` is resolved only in the environment where the dependent is finally planned, so a child scope that redefines `db` re-points every dependent without rebuilding them.
- Everything else in this ADR is unchanged. The `cleanupTimeoutMs` option (the release signal is independent from the session signal, which is already aborted after a failure) and the `failed` promise of a lease are part of the contract.
