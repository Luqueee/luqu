# Plan

## Scope and decisions

Today an application can be started two ways, and both ask the project to bend: `service()` needs a server that prints `TINFRA_READY http://127.0.0.1:<port>`, which no off-the-shelf server does in any language; `container()` needs an image that already exists. The goal is that **a project in any language can say how it already starts, and Tinfra handles the port and the lifetime**.

```ts
// before: the server must be edited to print TINFRA_READY
tinfra.bind(
  'api',
  service({ command: ['uvicorn', 'app:app'], ready: { type: 'http', path: '/health' } }),
);
// after: Tinfra chooses the port and hands it over the way this server expects
tinfra.bind(
  'api',
  service({
    command: ['uvicorn', 'app:app', '--port', '{port}'],
    ready: { type: 'http', path: '/health' },
  }),
);
tinfra.bind(
  'api',
  service({
    command: ['go', 'run', '.'],
    env: { ADDR: '127.0.0.1:{port}' },
    ready: { type: 'http', path: '/health' },
  }),
);
tinfra.bind(
  'api',
  service({
    command: ['npm', 'run', 'start'],
    env: { PORT: '{port}' },
    ready: { type: 'http', path: '/health' },
  }),
);
tinfra
  .use(docker())
  .bind(
    'api',
    container({ build: { context: '.' }, port: 3000, ready: { type: 'http', path: '/health' } }),
  );
```

Nothing here knows a language, a package manager or a framework: `command` is already any executable, and the new pieces are a port placeholder, a process group and a Dockerfile build.

Tried by hand before writing this plan, with a real Go HTTP service that needs a MongoDB and five required environment variables (a Tinfra session with a generic `container()` for the database and a `service()` for the server, a wrapper script standing in for what this change adds): it starts, answers `/health` and leaves nothing behind, **but** only after a wrapper that picks the port and prints `TINFRA_READY`; a launcher that starts the server as a child (what `make run` or `npm run` do) left the server running after the release, and the Tinfra process **could not exit for more than 90 seconds**, until the server was killed by hand, because the surviving server kept the service's output pipe open (the release itself returned). Both findings shape the decisions below.

Checked before writing this plan (type level, `tsc`, nothing run): `bind` accepts `source` and `contract` for any resource, and a `container()` that exposes `url` (`expose: { url: ({ host, port }) => … }`) type-checks with them. What is missing is the requirement and a test that says so, which this change adds.

Decisions to approve:

1. **`{port}` placeholder.** If any element of `command` or any string in `env` contains `{port}`, Tinfra picks a free loopback port, substitutes every occurrence and uses `http://127.0.0.1:<port>` as the `url`; no announcement is needed. One mechanism for every convention (a flag, `PORT`, `ADDR=host:port`, a config value), explicit, with no default. Without it the announcement works as today.
2. **Process group.** `npm run start`, `make run`, `poetry run`, `./gradlew bootRun` and shell wrappers start the real server as a child; stopping only the launcher leaves the server alive. Services are spawned in their own process group and the group is signalled. Release also **closes the child's output pipe**: a descendant that left the group would keep it open, and with it the Tinfra process could not exit. This applies to every service, so the README's "Tinfra does not own arbitrary descendants" becomes "owns the group, not what leaves it". A hard kill of Tinfra still leaves them (as today, out of scope).
3. **`container({ build })`.** `build: { context, dockerfile?, target?, args? }` instead of `image`. `ContainerRuntime` gains `build(spec, { signal }): Promise<string>` returning the image reference, implemented by the CLI engine (`docker build`), the API engine (a tar of the context, `.dockerignore` applied) and Testcontainers (`GenericContainer.fromDockerfile`). The reference is derived from a hash of the options, so Docker's layer cache works across sessions. The build runs on every session; a cached build takes about a second.
4. **`ready: { type: 'started' }` for a service without a port**, such as a background worker that runs from the same binary or image as the server and never listens. It is ready once the process has stayed alive for a settling time (default 1 s) and has no `url` output, so a dependent cannot reference one. A process that exits before that fails with its exit status.
5. **Typed client on containers** is documented and tested rather than built: a requirement and an example.

Out of scope (each with its reason):

- **Reading `package.json`, `Makefile`, `pyproject.toml` and the like** (`service({ script })`). Each ecosystem needs its own reader and its own choice of tool, which is the language-specific surface this change avoids; `command: ['npm', 'run', 'start']` already works with the process group. A per-ecosystem helper can be a follow-up, outside the core.
- **Removing built images.** Images are not containers: the reaper and the sweep do not touch them, and keeping them is what makes the next build fast. `docker image prune` removes them.
- **Compose `build:`.** `tinfra compose` reads Compose statically and does not execute it.
- **Windows process groups.** `-pid` signalling is POSIX; on Windows the service stops as before and descendants may remain. Said in the README.

## Target

```ts
// @tinfra/runtime/providers/processes: no new option; `{port}` is recognised in what already exists
export interface ServiceOptions {
  /** Executable and arguments; `{port}` is replaced by a free loopback port chosen for this run. */
  readonly command: readonly string[];
  readonly cwd?: string;
  /** Values may be references to other resources; `{port}` in a string is replaced as in `command`. */
  readonly env?: Readonly<Record<string, string | Ref>>;
  /** `started`: no port; ready once the process stayed alive `settleMs` (default 1000). */
  readonly ready:
    | Exclude<Ready, { type: 'exec' }>
    | { readonly type: 'started'; readonly settleMs?: number };
}

// @tinfra/runtime/containers
export interface BuildSpec {
  readonly context: string;
  readonly dockerfile?: string;
  readonly target?: string;
  readonly args?: Readonly<Record<string, string>>;
}
export interface ContainerRuntime {
  /** Builds the image and returns the reference to run; a cached build is not repeated. */
  build(spec: BuildSpec, options: { readonly signal: AbortSignal }): Promise<string>;
}

// @tinfra/runtime/providers
export interface ContainerOptions {
  readonly image?: string; // exactly one of image / build
  readonly build?: BuildSpec;
}
```

## Risks

- **The free port is chosen and released before the process binds it.** Another process can take it in between; the service then fails to start and says so. Not a silent failure, but a race.
- **Group signalling changes how a service meets Ctrl+C.** The terminal no longer delivers it to the child directly; Tinfra already handles the signal and stops the group, which the tests cover.
- **The API engine builds from a tar of the context.** Getting `.dockerignore` and symlinks right is the part most likely to differ from `docker build`; the conformance check builds a context with an ignored file and expects it absent.
- **A build is slow the first time** and its time is not part of the readiness timeout; `timeoutMs` of the binding covers it.
- **A literal `{port}` in an argument** is replaced; there is no escape. It is rare enough that adding one now would be speculative.
- **A new public API in two packages** (`runtime`, `containers`); each report is shown for approval.

## Phase 1: process group and `{port}`

**Tests:** a service that starts a grandchild leaves no process after release and a descendant that left the group does not keep the output pipe open after release; a worker with `started` becomes ready after the settling time and fails if it exits first; `{port}` in an argument and in an env value is replaced by the same free port, the service becomes ready without an announcement and exposes the right `url`; two services get different ports; an announcement still works without `{port}`; a launcher script that execs a server in another language stand-in is stopped with it.

- [x] 1.1 Spawn in a process group, signal the group and close the child's output (`@tinfra/runtime/providers/processes`).
- [x] 1.3 `ready: { type: 'started' }` for a service without a port.
- [x] 1.2 `{port}` substitution in `command` and `env`, the process config and readiness; README and an example in a non-Node language; API report with approval if any signature changes.

## Phase 2: building an image

**Tests:** the conformance suite builds a tiny context, runs it and checks `.dockerignore` for the CLI, API and Testcontainers engines; a failing build reports the end of its output; the same options give the same reference; by hand, a second build reuses the cache.

- [x] 2.1 `BuildSpec` and `ContainerRuntime.build` in the port and the conformance suite.
- [x] 2.2 The CLI, API and Testcontainers implementations, and `docker()`.
- [x] 2.3 API reports and registry with approval.

## Phase 3: `container({ build })` and the typed client

**Tests:** exactly one of `image` and `build`; a build failure leaves no container; the type test and a runtime test that bind a container with `contract` and `source` and get `{ url, client }`.

- [x] 3.1 `build` in `container()` and its provider.
- [x] 3.2 The container-with-contract test, README and an example; `verify:checks` and the Docker examples.

## Phase 4: progress while building

**Tests:** the builder's lines reach `onProgress` as they arrive, also when a chunk splits a line (API and Testcontainers) and from the CLI engine's output; a session receives the build's steps and details tagged with the resource; the command prints steps and hides details unless `--verbose`; by hand, `tinfra test` against a real Dockerfile shows the build.

- [x] 4.1 `BuildOptions.onProgress`, `AcquireContext.report`, `SessionOptions.onProgress` and `StartOptions.onProgress`.
- [x] 4.2 The container provider reports, the three engines stream, and the command prints.
- [x] 4.3 API reports with approval; README; `verify:checks` and the Docker examples.
