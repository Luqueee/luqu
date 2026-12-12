---
title: Manage resources for a test
description: Bind local services, Docker containers and Compose stacks to Luqu tests, with explicit ownership, readiness and cleanup.
---

Bind the infrastructure your test needs, then request its names in the test. Luqu starts dependencies in order and releases owned resources after use; declaring a project does not start infrastructure. Choose a managed resource when Luqu should own its lifecycle, or borrow an existing endpoint when it should not. For database and cache isolation, see [storage resources](/docs/guides/storage/).

## Containers and services

Install Docker and make sure its daemon is available. Register `docker()` before binding a container resource:

```ts
// luqu.config.ts
import { luqu, ref, service, docker, postgres } from 'luqu';

export default luqu
  .use(docker())
  .bind('db', postgres({ image: 'postgres:17' }))
  .bind('api', ({ db }) =>
    service({
      command: ['node', 'server.js'],
      env: { DATABASE_URL: ref(db, 'url'), PORT: '{port}' },
      ready: { type: 'http', path: '/health', timeoutMs: 30_000 },
    }),
  );
```

Provide `server.js` and make sure it listens on `PORT` and returns a 2xx response from `/health`. `ref` establishes the dependency and resolves the output at startup; it is not the literal URL. A service can instead announce `LUQU_READY http://127.0.0.1:<port>` on stdout, or use a fixed `port`. For a worker without a listening port use `ready: { type: 'started' }`, which has no `url` output. Commands are argument arrays, not shell commands. `cwd` and `env` configure the process; Luqu stops its process group during cleanup.

```ts
import { expect } from 'vitest';
import { vitest } from 'luqu/vitest';
import lq from './luqu.config';

const test = lq.test(vitest);
test('API is ready', { needs: ['api'] }, async ({ api }) => {
  expect((await fetch(`${api.url}/health`)).ok).toBe(true);
});
```

Run `luqu test` with Vitest configured for the project. The test fetches the service's health endpoint after readiness; a failed assertion means the endpoint did not return a successful HTTP response.

For an image without a built-in resource, use `container`:

```ts
import { container, luqu, docker } from 'luqu';

export default luqu.use(docker()).bind(
  'cache',
  container({
    image: 'redis:7',
    port: 6379,
    ready: { type: 'exec', command: ['redis-cli', 'ping'] },
    expose: { url: ({ host, port }) => `redis://${host}:${port}` },
  }),
);
```

Alternatively specify `build: { context: '.', dockerfile: 'Dockerfile', target: 'runtime', args: {} }` instead of `image`. Outputs include `host`, `port`, `address`, and any `expose` outputs. Published ports are random by default; a fixed `hostPort` can collide between sessions. Common built-in resource overrides include `image`, `pull`, `port`, `hostPort`, `env`, `command`, and `ready.timeoutMs`.

`docker()` uses the Docker CLI by default. `docker({ via: 'api', connection: { socketPath: '/var/run/docker.sock' } })` uses the Engine API; without a connection it honors `DOCKER_HOST` or the default socket. `testcontainers()` is another container engine, loaded when first used and requiring the Testcontainers package. Docker's default reaper removes its containers if the process dies; `docker({ reaper: false })` disables crash cleanup when the socket cannot be mounted. Clean exits still release containers. See the [container example](https://github.com/Luqueee/luqu/tree/main/examples/containers).

## Existing infrastructure and values

`external({ url: '...' })` borrows outputs: Luqu does not start, check, reset, or stop that infrastructure. Do not log URLs containing credentials. Use a disposable environment for tests that mutate shared infrastructure.

```ts
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { external, luqu } from 'luqu';

export default luqu
  .bind('db', external({ url: process.env.DATABASE_URL ?? '' }))
  .value('scratch', () => mkdtemp(join(tmpdir(), 'luqu-')), {
    scope: 'test',
    dispose: (dir) => rm(dir, { recursive: true, force: true }),
  })
  .value('settings', () => ({ mode: 'test' }), { scope: 'session' });
```

A test-scoped value is created and disposed per test; a session-scoped value is shared within the worker session. Values can declare dependencies through `needs`. See [values and borrowed resources](https://github.com/Luqueee/luqu/tree/main/examples/object).

## Docker Compose

Use an existing Compose file when the stack itself is the source of truth:

```ts
import { luqu, compose } from 'luqu';

export default luqu.use(compose('./compose.yaml', { name: 'stack' }));
```

Place `compose.yaml` beside the configuration, then request the service bindings your tests need. Each Compose service becomes a binding with `host` and, for published ports, `port` and `port<container>` outputs. Luqu invokes real `docker compose up --wait` using an isolated project name and random host ports, then `down -v` on cleanup. Docker and the Compose plugin must be installed. `luqu generate` writes service types; with the explicit name above the output is `.luqu/stack/infra.ts`. `luqu compose <name> <files...> --check` checks the generated output without writing it. A Compose health check is useful when merely starting a container does not mean its application is ready. See the [complete Compose example](https://github.com/Luqueee/luqu/tree/main/examples/compose).

## Isolation and cleanup

Ordinary owned resources are session-lived, so their state is shared unless configured otherwise. For supported databases, bind with `isolate: 'test'` or `isolate: 'suite'` to copy a migrated template per test or test file; `keep: 'on-failure'` retains failed copies for diagnosis. For supported container resources, `fresh: 'test'` or `fresh: 'suite'` starts a fresh resource instead. See [Storage](/docs/guides/storage/) for the database and cache workflows.

Luqu releases resources in reverse dependency order even after errors or cancellation. If readiness times out, check the command, container logs, health path, image availability and Docker access; increase the readiness timeout only when the application really needs longer. A fixed port may already be occupied. Crash cleanup depends on the selected runtime, and borrowed infrastructure is never cleaned up by Luqu. Do not treat a shared external database as isolated simply because it is bound to a project.
