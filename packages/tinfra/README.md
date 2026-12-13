# tinfra

Install `tinfra` as a development dependency. Use these import paths from the same package:

| Import                              | Use                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------ |
| `tinfra`                            | Projects, resources, typed clients, contracts, sources and artifact generation |
| `tinfra/node-test`, `tinfra/vitest` | Integrate the test runner you use                                              |

`@tinfra/cli` is executable-only. `@tinfra/kit` adds structured setup and probe workflows;
`@tinfra/workspaces` runs HTTP services in the workspaces of a pluggable runtime;
`tinfra` contains portable contracts. Tinfra installs the SDKs for its built-in
browser, database and container adapters, but loads them only when used. It does not
install Docker, browser binaries or operating-system libraries during package installation.

`tinfra` provides protocol contract types and declaration functions. HTTP
contracts support GET, POST, PUT, PATCH and DELETE, including structured inputs
for paths, queries, headers and bodies and status-specific responses. Portable HTTP
operations reference schema IDs and preserve parameter locations and requiredness;
query arrays use form style with explode true.

`decodeWebContract` validates portable version 1 web contracts at an external-data
boundary. Pages and elements carry stable IDs and provenance; elements have a
semantic locator or an opaque diagnostic. Optional route evidence and associations
remain evidence rather than declared expectations.

On first use of Chromium, the built-in browser drivers reuse a compatible local
browser or cached revision, or download the revision pinned for that driver. The
first download needs network access; warm launches can run offline. Puppeteer
also honors `PUPPETEER_EXECUTABLE_PATH`. Firefox and WebKit remain explicit
Playwright installations. Tinfra does not install missing system libraries.

Export a `tinfra` project from `tinfra.config.ts`. Bind services with `service()` and
declare a source to discover their HTTP contracts:

```ts
import { tinfra, service } from 'tinfra';

export default tinfra.bind(
  'api',
  service({
    command: ['node', 'server.js'],
    ready: { type: 'http', path: '/health' },
  }),
  {
    source: {
      kind: 'express',
      root: '.',
      entry: 'server.ts',
      operation: { id: 'list', path: '/items' },
    },
    openapi: 'docs/api.json',
  },
);
```

The `tinfra` package provides the `tinfra` command. It fetches the matching
`@tinfra/cli` on demand using npm, pnpm or Bun, depending on how the command
was launched. Node.js 24 and the selected package manager are required.
Run `tinfra generate` to write `.tinfra/api/contract.ts`; import its `contract` and
pass it to `bind` alongside `source` to give tests a typed client. `tinfra generate
--check` reports missing or stale contracts and OpenAPI documents without writing.
Commit generated contracts and OpenAPI documents, but not `.tinfra/*/source-*.json`
discovery caches. Generation refuses to replace handwritten files at its
contract and OpenAPI output paths. OpenAPI output requires a source.

Scripts can import `generateProjects`, `checkProjects`, `testProjects` and
`cleanProjects` from `tinfra` without invoking the CLI. The required
configuration, discovery and generation tooling is installed with Tinfra.
The project API returns results rather than
setting the caller's exit code; pass an output callback to receive runner output.

For consent-based browser observation, declare a direct service binding with a
fixed port and HTTP readiness check, then set `source: { kind: 'web', driver:
'playwright' }` (or `driver: 'puppeteer'`) without `path`. `tinfra.webBinding(name)`
returns only the configured command, effective working directory, fixed port,
and explicit driver when that metadata is safe to use; it never returns service
environment values or resolves resource references.

Use `lq.test(vitest)` from `tinfra/vitest` to declare tests, then run `tinfra test`; pass file paths or name filters (`tinfra test checkout.test.ts`) to run only those. `tinfra test --only=api` hosts only `api` and what it depends on; a test that needs another resource fails with `missing_resource`.

To omit `needs`, opt in with `lq.testing({ inferNeeds: true })` in `tinfra.config.ts`. Declare `const test = lq.test(vitest)` (or use `nodeTest`) in the test file and destructure the bindings in the inline callback: `test('creates an order', async ({ checkout, sql }) => { … })`. Tinfra hosts the inferred dependencies unless `--only` overrides the selection. Use explicit `needs` for callbacks that cannot be analyzed statically.

Outside `tinfra test`, use `test('creates an order', async ({ use }) => { … })`. `await use('checkout')` returns the typed binding; `await use(['checkout', 'sql'])` returns an ordered, typed tuple. Requests in one test share acquired dependencies and Tinfra closes them when the test ends.

For a factory client that must not be shared between tests, bind it with
`{ clientScope: 'test', client: async (outputs, { signal }) => ... }`. The
resource still lives in its usual scope; each test creates and disposes its own
client. Session and suite values expose the resource outputs, but not the
test-scoped client. Factories must honor `signal` and clean up any partially
acquired resources when cancelled. Returned clients can implement
`Symbol.asyncDispose` or `Symbol.dispose` for cleanup.
Client factories also receive `outputRoot`: the effective generated-artifact directory, relative to
the project root for a project setting or default, and absolute when supplied by `tinfra test`. In
the latter case `outputProject` identifies the project directory that owns the output.

For a trusted local unary gRPC service on POSIX, import `grpc` from `tinfra`
and pass an absolute Unix socket path:

```ts
import { grpc } from 'tinfra';

await using client = grpc.client({
  socketPath: '/run/user/1000/service.sock',
  security: { kind: 'insecure' },
});
```

Use `socketPath` instead of `baseUrl`, not both. The Unix socket transport does
not use TLS or fall back to TCP; the service and socket directory permissions
control local access. Unary calls, deadlines, cancellation and channel
disposal are unchanged. Unix transport is not supported on Windows.

The command reports with levels (`Starting resources`, `Ready: db, api`, `Wrote ...`), as plain text without a terminal or with `NO_COLOR`; an error prints its message only, and `tinfra --verbose <command>` adds the stack and causes.
Services start once per session. The server prints `TINFRA_READY http://127.0.0.1:<port>` on
stdout, or the command or `env` holds `{port}` and Tinfra hands over a free port, in any language
(`service({ command: ['uvicorn', 'app:app', '--port', '{port}'], ready: ... })`). A worker with no
port uses `ready: { type: 'started' }`. Each service runs in its own process group and release
stops the whole group; Tinfra does not own processes that left it.

Third-party frameworks can attach an `adapters` array to the default export with
`Object.assign`. Use `defineSourceAdapter` from `tinfra` to validate,
discover and fingerprint a source; augment `TinfraSources` to type its kind.
Built-in kinds cannot be overridden. Fiber and Gin analysis on a cache miss
requires Go 1.25, even with a prebuilt helper.
