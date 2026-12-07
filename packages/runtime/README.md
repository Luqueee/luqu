# @luqu/runtime

Run owned local services inside a scoped environment. Start commands are direct executables. The server either prints `LUQU_READY http://127.0.0.1:<port>` after binding a loopback listener, or the command or environment holds `{port}` and the runtime puts a free loopback port there (`['uvicorn', 'app:app', '--port', '{port}']`, `env: { PORT: '{port}' }`), whatever language the server is in. A configured HTTP check must pass before dependents start. A background worker with no port uses `ready: { type: 'started' }`. Service URL references are resolved within each run.

A command may be a launcher (`npm run start`, `make run`): each service runs in its own process group (on POSIX) and releasing it stops the whole group, then closes its output. A process that left the group, and anything left after a hard kill of the host, is not recovered; on Windows only the child is stopped.

A container resource runs an image that exists (`container({ image: 'redis:7' })`) or one built from the project's own Dockerfile (`container({ build: { context: '.' }, port: 3000 })`, with `dockerfile`, `target` and `args` when needed). The build runs before the container starts and Docker's layer cache applies from one session to the next; built images are not removed (`docker image prune`). Expose a `url` (`expose: { url: ({ host, port }) => … }`) and the resource accepts `source` and `contract` like a service, so a test gets a typed `client`.

## Modules

Each directory of `src/` is one module with its own entry (`index.ts`); the dependency edges are registered in `tooling/policies/registry.json` and checked by `bun run check:architecture`.

| Module       | Holds                                                                                                                                                                                                       | Depends on                                                                             |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `resources`  | `Resource`, `Provider`, `Lease`, `Ref`, `LuquError`: the description of what a test needs                                                                                                                   | `databases` (types only), `containers` (the `ContainerRuntime` type of `Capabilities`) |
| `graph`      | `plan` and `select`: validation and ordering of an environment                                                                                                                                              | `resources`                                                                            |
| `execution`  | `withSession`: acquire, ready and release, in the right order                                                                                                                                               | `resources`, `graph`, `containers`                                                     |
| `databases`  | the schema types, `SchemaSource`, and the relational family in `relational/`: the `RelationalDriver` port, the shared `relationalClient` and `relationalSchemaSource`, and `runRelationalDriverConformance` | nothing                                                                                |
| `containers` | the `ContainerRuntime` port, its conformance suite, image builds and orphan cleanup                                                                                                                         | nothing                                                                                |
| `providers`  | the container provider, `external` and the readiness probes; `providers/processes` holds the local service provider                                                                                         | `resources`, `containers`                                                              |

A database technology is a value that implements the relational port; a store of another kind (key-value) gets a sibling port next to `relational/`, not a change to it.
