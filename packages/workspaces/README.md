# @luqu/workspaces

Run an HTTP service in the workspaces of a pluggable runtime, as a Luqu resource. Install it next to `luqu`:

```ts
import { luqu } from 'luqu';
import { nestlet, workspaces } from '@luqu/workspaces';

const sandbox = workspaces(nestlet('/fixtures/input.json'));
export default luqu.bind(
  'api',
  sandbox({ imageId: 'http', argv: ['/app'], guestTcpPort: 8080 }, { readyPath: '/health' }),
);
```

Luqu opens one connection per session, shares it between that session's workspaces, publishes `url` only after `readyPath` answers 2xx, and releases everything when the session ends. Loading or planning a project starts nothing.

`nestlet(source)` is the bundled runtime. It needs the optional peer `@nestlet/client` 0.1.1, loaded when a workspace starts. `source` is the path of a JSON file with the host's `executable`, `assets` and `images`, read when the first workspace starts, or the client options themselves (`{ host }` to launch one, `{ socketPath }` for a running one).

To run elsewhere, implement `WorkspaceRuntime` (`connect()` returns a connection that acquires `WorkspaceInstance`s) and pass it to `workspaces()`. Check it with `runWorkspaceRuntimeConformance(runtime, { spec })`, which returns checks to register with your test framework. `ready()` returns `{ url }`: an `https:` origin for any host, or an `http:` origin for `127.0.0.1` or `[::1]`, with no path, query or credentials. `failed` is optional for runtimes that cannot report a later failure. A workspace gets no inputs from other resources, so a remote one cannot reach a database that Luqu started locally.
