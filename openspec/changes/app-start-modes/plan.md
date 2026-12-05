# Plan

## Scope and decisions

Today an application can be started two ways, and both ask the project to bend: `service()` needs an explicit `command` and a server that prints `LUQU_READY http://127.0.0.1:<port>`; `container()` needs an image that already exists. A project that starts with `npm start` or `docker build` has to duplicate the command and, for a service, edit the server. The goal is that **a project can say "run my `start` script" or "build my Dockerfile" and nothing else**.

```ts
// before
luqu.bind(
  'api',
  service({ command: ['node', 'server.js'], ready: { type: 'http', path: '/health' } }),
);
// after
luqu.bind('api', service({ script: 'start', ready: { type: 'http', path: '/health' } }));
luqu
  .use(docker())
  .bind(
    'api',
    container({ build: { context: '.' }, port: 3000, ready: { type: 'http', path: '/health' } }),
  );
```

Checked before writing this plan (type level, `tsc`, nothing run): `bind` accepts `source` and `contract` for any resource, and a `container()` that exposes `url` (`expose: { url: ({ host, port }) => … }`) type-checks with them. What is missing is the requirement and a test that says so, which this change adds.

Decisions to approve:

1. **`service({ script })`.** Reads `package.json` in `cwd`, runs `<pm> run <script>`. The package manager comes from `packageManager`, else the lockfile, else `npm`. Exactly one of `command` and `script`. A missing script fails before starting anything and lists the scripts that exist. Luqu does not guess which script to run: the project says it.
2. **`port: { env: 'PORT' }`.** A script does not print `LUQU_READY`. Luqu picks a free loopback port, passes it in the named variable and uses `http://127.0.0.1:<port>` as the `url`. `script` defaults to `PORT`; `command` keeps the announcement unless `port` is given. One mechanism for both, so an existing server that reads `PORT` needs no edit either.
3. **Process group.** `npm run start` starts `node` as a child; stopping only `npm` leaves `node` alive. Services are spawned in their own process group and the group is signalled. This also applies to `command`, so the README's "Luqu does not own arbitrary descendants" becomes "owns the group, not what leaves it". A hard kill of Luqu still leaves them (as today, out of scope).
4. **`container({ build })`.** `build: { context, dockerfile?, target?, args? }` instead of `image`. `ContainerRuntime` gains `build(spec, { signal }): Promise<string>` returning the image reference, implemented by the CLI engine (`docker build`), the API engine (a tar of the context, `.dockerignore` applied) and Testcontainers (`GenericContainer.fromDockerfile`). The reference is derived from a hash of the options, so Docker's layer cache works across sessions. The build runs on every session; a cached build takes about a second.
5. **Typed client on containers** is documented and tested rather than built: a requirement and an example.

Out of scope (each with its reason):

- **Removing built images.** Images are not containers: the reaper and the sweep do not touch them, and keeping them is what makes the next build fast. `docker image prune` removes them.
- **Compose `build:`.** `luqu compose` reads Compose statically and does not execute it.
- **Windows process groups.** `-pid` signalling is POSIX; on Windows the service stops as before and descendants may remain. Said in the README.
- **Choosing the script automatically** (`dev`, `start`, `serve`): ambiguous and wrong more often than right.

## Target

```ts
// @luqu/runtime/processes
export interface ServiceOptions {
  readonly command?: readonly string[]; // exactly one of command / script
  readonly script?: string;
  readonly args?: readonly string[]; // appended after `--` for a script
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string | Ref>>;
  readonly port?: { readonly env: string }; // defaults to { env: 'PORT' } with `script`
  readonly ready: Exclude<Ready, { type: 'exec' }>;
}

// @luqu/runtime/containers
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

// @luqu/runtime/providers
export interface ContainerOptions {
  readonly image?: string; // exactly one of image / build
  readonly build?: BuildSpec;
}
```

Package manager choice, as a pure function with a table test:

```ts
function packageManager(
  pkg: { packageManager?: string },
  files: readonly string[],
): 'bun' | 'pnpm' | 'yarn' | 'npm';
```

## Risks

- **The free port is chosen and released before the process binds it.** Another process can take it in between; the service then fails to start and says so. Not a silent failure, but a race.
- **Group signalling changes how a service meets Ctrl+C.** The terminal no longer delivers it to the child directly; Luqu already handles the signal and stops the group, which the tests cover.
- **The API engine builds from a tar of the context.** Getting `.dockerignore` and symlinks right is the part most likely to differ from `docker build`; the conformance check builds a context with an ignored file and expects it absent.
- **A build is slow the first time** and its time is not part of the readiness timeout; `timeoutMs` of the binding covers it.
- **A new public API in three packages** (`runtime`, `containers`, `luqu` facade types); each report is shown for approval.

## Phase 1: process group and `port`

**Tests:** a service that starts a grandchild leaves no process after release; a service with `port: { env: 'PORT' }` and no announcement becomes ready and exposes the right `url`; two services get different ports; an announcement still works without `port`.

- [ ] 1.1 Spawn in a process group and signal the group (`@luqu/runtime/processes`).
- [ ] 1.2 `port: { env }` in `ServiceOptions`, the process config and readiness; API report with approval.

## Phase 2: `script`

**Tests:** `packageManager` for each field and lockfile and the fallback; a missing script and a missing `package.json` fail naming the scripts; `args` after `--`; exactly one of `command` and `script`; by hand, a real `npm run start` that starts a child, stopped without leftovers.

- [ ] 2.1 `packageManager` and reading `package.json`.
- [ ] 2.2 `script` and `args` in `service()`; README and an example.

## Phase 3: building an image

**Tests:** the conformance suite builds a tiny context, runs it and checks `.dockerignore` for the CLI, API and Testcontainers engines; a failing build reports the end of its output; the same options give the same reference; by hand, a second build reuses the cache.

- [ ] 3.1 `BuildSpec` and `ContainerRuntime.build` in the port and the conformance suite.
- [ ] 3.2 The CLI, API and Testcontainers implementations, and `docker()`.
- [ ] 3.3 API reports and registry with approval.

## Phase 4: `container({ build })` and the typed client

**Tests:** exactly one of `image` and `build`; a build failure leaves no container; the type test and a runtime test that bind a container with `contract` and `source` and get `{ url, client }`.

- [ ] 4.1 `build` in `container()` and its provider.
- [ ] 4.2 The container-with-contract test, README and an example; `verify:checks` and the Docker examples.
