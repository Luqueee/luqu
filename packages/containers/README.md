# @luqu/containers

Everything that runs in a container for Luqu, organized by one question each:

| Folder           | Question                    | What lives there                                                                         |
| ---------------- | --------------------------- | ---------------------------------------------------------------------------------------- |
| `src/engines/`   | **How** is a container run? | One folder per engine; each implements `ContainerRuntime` (the port of `@luqu/runtime`). |
| `src/resources/` | **What** runs?              | One file per technology, grouped by category; each follows `ContainerResourceSpec`.      |

```
src/
  index.ts                  the only public barrel
  engines/
    docker/                 the Docker engine: docker({ via }) picks a transport
      cli/                  transport: the `docker` binary
      api/                  transport: the Docker Engine API through dockerode
    testcontainers/         the Testcontainers engine: testcontainers()
      api/                  the code that talks to the testcontainers library
  resources/
    define.ts conformance.ts  the contract and the check every resource passes
    databases/ postgres.ts
    caches/    redis.ts
```

## Engines

```ts
import { docker } from '@luqu/containers';

docker(); // via: 'cli': runs the `docker` binary, no dependencies, uses your `docker login`
docker({ via: 'cli', binary: '/usr/local/bin/docker' });
docker({ via: 'api', connection: { socketPath: '/var/run/docker.sock' } }); // needs `dockerode`
```

`dockerode` is an optional peer dependency, loaded on the first operation of `via: 'api'`. Importing this package loads nothing. See ADR 0011.

`testcontainers()` is an engine of its own (optional peer `testcontainers`, pinned to 12.2.2 because published ports are forced onto 127.0.0.1 through members the library keeps `protected`; a test checks it). Use it as `luqu.use(testcontainers())`.

A new engine is a new folder under `engines/` that passes `runContainerConformance` from `@luqu/runtime`. Every engine folder uses the same file names: `index.ts` (exports), `<engine>.ts` (factory), `runtime.ts` (the `ContainerRuntime`), `loader.ts` (lazy loading of the peer), `adapter.ts` (the code that talks to the tool) and `model.ts` (types). The code that talks to a tool lives in a folder named for how it talks to it (`cli/`, `api/`); the engine folder holds only its factory and public types.

## Resources

```ts
import { docker, postgres, redis } from '@luqu/containers';

const lq = luqu.use(docker()).bind('db', postgres()).bind('cache', redis());
```

Every resource takes its own options plus the common overrides, and what you pass wins over the defaults of the technology:

```ts
postgres({
  database: 'shop',
  image: 'postgres:16',
  port: 5433,
  hostPort: 40000,
  env: { EXTRA: '1' },
  ready: { timeoutMs: 120_000 },
});
```

`hostPort` pins the port on your machine. By default a free one is chosen, which lets sessions run in parallel; a pinned port collides when two sessions start at once.

Defaults of `postgres()`: image `postgres:17`, user `postgres`, database `app`, password `luqu` (the container only listens on 127.0.0.1 and lives for one session).

### Isolating data per test

`bind('db', postgres({ migrate: [...] }), { isolate: 'test' })` (or `'suite'`, one database per test file) gives each test a private copy of the database: the test sees the same `url` and `client` as always, pointed at its own database, which is dropped when the test ends. Luqu migrates a template once per session with your `migrate` command (it gets the template in `DATABASE_URL`) and copies it for each test; without `migrate` the copies start empty. It needs `pg`, PostgreSQL 13 or later and a role that can create databases (the default one can).

`keep: 'on-failure'` next to `isolate` leaves the database of a failed test in place: Luqu writes `Kept "db" of test "...": postgres://...` to standard error, and when `luqu test` finishes it lists what was kept and, in an interactive terminal, waits for Enter before removing the session, so you can connect with `psql`. Without a terminal (CI) it lists them and releases at once. Passing tests still drop their database. A test counts as failed when its body throws; a test that the runner abandons (a runner timeout) is not detected. The URL includes the password of the session's own container.

Services that reference the database with `ref(db, 'url')` start in the database's scope, including services downstream of them. Use free ports for scoped services so concurrent copies can run. Luqu stops those services before dropping the copy. A borrowed `external` database cannot be isolated. Many workers with large pools can exhaust PostgreSQL's `max_connections` (100 by default).

`bind('cache', redis(), { store: true, fresh: 'test' })` (or `'suite'`) is the other way to a private store: Luqu starts a new server for every test (or test file) and stops it when the scope closes, even if a test failed. Servers that start in milliseconds (`redis()`, `valkey()`, `dragonfly()`) are its use: the test client and any service that references the server see the same private data, with no limit of databases and no copy. Services that reference it start in the same scope. It works for any resource Luqu starts, not borrowed ones (`external`), and it is an alternative to `isolate`, not a complement. Each scope pays a container start, and parallel tests start as many servers at once; for a relational database with a migration prefer `isolate`.

### Adding a technology

A technology is one file in `src/resources/<category>/`, written with `defineContainerResource` and exported from `src/resources/index.ts`. It declares `name`, `defaultImage` (tag pinned, never `latest`), `defaultPort`, `outputs` and a pure `build` that returns its environment, readiness probe and output functions. The catalog test runs `checkResourceSpec` on every resource, so a new one is checked without writing a test for the rules; add only a test of its own behavior. Third parties can write a resource outside this repository with the same contract and the same check.
