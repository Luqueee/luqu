# 0011 — `@tinfra/containers`: container runtime adapters

Status: proposed; accepted when the maintainer approves the first implementing PR.

## Decision

`@tinfra/containers` is an optional package that implements the `ContainerRuntime` port of `@tinfra/runtime` (ADR 0010) over third-party libraries. `@tinfra/runtime` keeps depending only on `effect`; it already ships the CLI adapter (`createDockerRuntime`) as the default. The `api` transport uses `dockerode` (version to be confirmed, 5.0.1 recommended) and a `testcontainers` transport follows with the same contract.

## Public API

`docker()` is the only entry point. Docker is the platform; `via` is how Tinfra talks to it.

```ts
import type { ContainerRuntime } from '@tinfra/runtime';

/** Daemon connection for `via: 'api'`. Without options the adapter honors DOCKER_HOST and the default socket. */
interface ContainerConnection {
  readonly socketPath?: string;
  readonly host?: string;
  readonly port?: number;
  readonly protocol?: 'http' | 'https';
}

type DockerOptions =
  | { readonly via?: 'cli'; readonly binary?: string } // default: runs the `docker` binary, no dependencies
  | { readonly via: 'api'; readonly connection?: ContainerConnection }; // Docker Engine API, uses `dockerode`

/** Registers the container capability on a `tinfra` object: `tinfra.use(docker({ via: 'api' }))`. */
function docker(options?: DockerOptions): ContainerPlugin;
```

- Everything is exported from the package root; there are no subpaths. `ContainerPlugin` exposes the `ContainerRuntime` port of `@tinfra/runtime` for code that needs it directly.
- Resources never receive a container runtime as a parameter: `postgres()` and friends ask the registered `containers` capability, and fail at start with a clear message when none was registered. Registering two in the same scope is an error; a child scope redefines it with `with`.
- `via: 'cli'` is the default because it needs no dependency (it is the adapter already shipped in `@tinfra/runtime`, which moves behind this entry) and uses the user's `docker login`. `via: 'api'` serves hosts without the binary, remote daemons and Podman through a socket. `via: 'testcontainers'` serves users who already depend on that library.
- The factory is synchronous. The third-party library of a `via` is loaded with a dynamic `import()` on the first operation, so importing `@tinfra/containers` loads nothing. A missing library fails there with `Install "dockerode" to use docker({ via: 'api' })` (and `cause`).
- The public types never mention `dockerode` or `testcontainers`: the connection type is our own. Accepting an existing client instance is deliberately out of scope.

## Staging

`docker()` returns a `ContainerPlugin`: the `ContainerRuntime` port plus `capability: 'containers'`, which is what `tinfra.use` registers it by; it is still usable directly as a runtime. The first implementation covers `via: 'cli'` and `via: 'api'`; `via: 'testcontainers'` is a later step and is rejected with an explicit error until then. The CLI adapter that lived in `@tinfra/runtime` moved to this package as the `cli` transport (clean cutover, no alias): `@tinfra/runtime` keeps the port and `runContainerConformance`.

## Behavior contract

Identical to the CLI adapter; every adapter must pass `runContainerConformance`.

1. Each requested container port is published on `127.0.0.1` on a random host port, returned in `ports`.
2. Every label in the spec is applied; each container also gets a unique name so an aborted `run` can be cleaned up.
3. A missing image is pulled before creating the container (as `docker run` does), honoring the signal.
4. `exec` returns the exit code and stdout (stdout and stderr streams are demultiplexed); `logs` returns both.
5. `remove` force-removes and is idempotent: a missing container is success.
6. Aborting during `run` waits for the in-flight create to settle, removes the container and rejects with the signal reason; no container with the spec's labels remains.
7. Errors keep the library error as `cause`, name the operation and never include `env` values (they are usually passwords).

## Packaging

- `dependencies`: `@tinfra/runtime` (type-only use of the port). `peerDependencies`: `dockerode` and `testcontainers`, both optional through `peerDependenciesMeta`; only the one a `via` needs is loaded. The workspace pins exact versions of `dockerode` and `@types/dockerode` as development dependencies.
- Registry: package `@tinfra/containers` (profile `adapter`, depends on `@tinfra/runtime`), modules `@tinfra/containers/engines`, `engines/docker`, `engines/docker/cli` and `engines/docker/api` (`effectExecution`), later `resources` for the containerized resources, and `dockerode` added to the allowed external dependencies.

## Code style

The repository rules apply (`AGENTS.md`, spec §14-17). For this package:

- Functions and modules, no classes. Promises at the public boundary; no Effect inside adapters.
- Named exports, `export type` for types, extensionless relative imports, no `any`, casts or non-null assertions.
- `readonly` everywhere, an options object instead of more than four parameters, an `AbortSignal` on every operation that waits.
- One-line comment on each public symbol, saying why, not what.
- Tests are table-driven and hermetic, using a fake client injected through an internal factory that is not exported from the package. Conformance against a real daemon runs separately and is documented, not part of the default suite.

## Out of scope

Docker Compose, accepting an existing client, image build, networks and volumes.

## Amendment: Testcontainers is an engine, not a transport

`docker({ via: 'testcontainers' })` was never implemented and is withdrawn: Testcontainers is not a way of talking to Docker, it is another container engine. It is `testcontainers()`, a sibling of `docker()` under `src/engines/testcontainers`, returns a `ContainerPlugin`, and passes the same `runContainerConformance`, including pinned host ports. `testcontainers` is an optional peer dependency loaded with a dynamic `import()` on the first operation, like `dockerode`. `docker()` keeps `via: 'cli' | 'api'`, the two transports of the Docker engine.
