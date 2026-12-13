# 0016 — Remote workspace endpoints

Status: proposed; amends ADR 0015 and is accepted when the maintainer approves the PR that introduces it.

## Context

ADR 0015 closes with two risks: the port has one real runtime, and it only accepts loopback endpoints. The next runtime the maintainer wants is a remote sandbox service, which is the case most likely to break both assumptions. E2B is the first target.

What E2B's documentation says, and what that implies:

- A sandbox's service is reached through a public URL, `https://${sandbox.getHost(port)}`, that is public by default. Access can be restricted, and a restricted URL needs credentials on each request. The proxy terminates TLS, so the URL is HTTPS even when the service inside speaks HTTP.
- Sandboxes are created with a timeout and destroyed with `kill`.
- Daytona, the other service considered, returns a preview URL whose token travels in a request header.

Not verified yet, and to confirm against the SDK in the implementing PR: how to start a background command, how to extend a sandbox's timeout, and the default timeout.

The current port cannot express a remote workspace. `WorkspaceEndpoint` is `{ host: '127.0.0.1', port }`, so an HTTPS hostname is rejected as "not loopback". `WorkspaceInstance.failed` is required, but a remote service may have no way to say that a sandbox died.

## Decision

### The endpoint is an origin

```ts
interface WorkspaceEndpoint {
  readonly url: string;
}
```

Tinfra accepts it when it parses as a URL and:

- the scheme is `https:`, for any host; or the scheme is `http:` and the host is `127.0.0.1` or `[::1]`;
- it carries no path other than `/`, no query, no fragment, and no username or password.

Anything else fails the resource with `Workspace returned an invalid endpoint`. The message omits the URL, which may hold a secret. `url` is published as the URL's origin, and the readiness probe appends `readyPath` to it, still without following redirects.

Plain HTTP stays limited to loopback so that no readiness probe or test traffic crosses a network in clear. `localhost` is not accepted: it is a name, not an address, and its resolution is not under Tinfra's control. A runtime that forwards a port to the host returns `http://127.0.0.1:<port>`.

### `failed` is optional

`WorkspaceInstance.failed` may be omitted by a runtime that cannot detect a later death. Tinfra then learns of it only through readiness or the tests that use the workspace. A never-settling promise would claim a guarantee the runtime does not give.

### No per-request credentials yet

An endpoint that needs a header on every request is not supported. Doing it means a `headers` output that `tinfra/http` clients apply, which changes `tinfra` as well as `@tinfra/workspaces`. It is deferred until a runtime needs it. E2B's default public URLs need none, so the first runtime is unaffected; restricted URLs and Daytona's preview tokens are out of reach until then.

### Topology is documented, not detected

A workspace resource takes no inputs from other resources, so a service in a remote sandbox cannot be pointed at a database Tinfra started on the developer's machine. Supported services are self-contained, or reach external infrastructure through the `env` the runtime's spec carries. The documentation says so; Tinfra does not try to detect it.

### Migration

Only the Nestlet runtime changes: it maps the client's `{ host, port }` to `http://127.0.0.1:<port>`. The conformance suite checks the endpoint with the same rules the resource applies, and compares workspaces by `url`. `@tinfra/workspaces` is in its first alpha, whose changeset states that APIs may change, so no compatibility shim is kept.

## Second runtime

The port's second implementation is a Docker runtime that lives in the package's tests, over the `docker()` engine of `tinfra/resources`. It passes `runWorkspaceRuntimeConformance` against a real Docker engine and serves HTTP from a `busybox` container. It forwards the port to `127.0.0.1`, starts from an image reference instead of a registered OCI layout, and cannot report a later failure, so it leaves `failed` out. The port needed no change for it. It is not exported: a runtime over Docker would duplicate `container()`.

E2B was the first remote target and was dropped because it is a paid service. The widening above stays: it is what any remote runtime needs, and E2B's documentation was the evidence for it. No remote runtime exists yet, so the `https` path is exercised only by Tinfra's own tests. When one is built, it should check three things this ADR left open: how a runtime bounds a sandbox's lifetime, how it removes leftovers after a crash, and whether the provider's URLs need credentials.

## Alternatives considered

- **Keep `{ host, port }` and add `secure`.** Rejected: SDKs return URLs, and parsing one handles IPv6, default ports and schemes in one place.
- **A second port for remote runtimes.** Rejected: the lifecycle, sharing and cleanup are identical; only the endpoint differs.
- **Accept plain HTTP to any host.** Rejected: probes and tests would cross a network unencrypted, and later headers would leak.
- **Keep `failed` required with a promise that never settles.** Rejected: it hides what the runtime cannot do.
- **Add `headers` now.** Rejected: nothing consumes them yet, and consuming them reaches into `tinfra`.

## Out of scope

- Credentials on requests, and runtimes that need them.
- A reaper for leaked remote workspaces, and lifetime renewal in the port itself.
- Sending local resources to a remote workspace, through tunnels or otherwise.

## Risks

- **No remote runtime yet.** The `https` endpoint rules are tested with fakes, not with a provider, so the first real one may still need a change.
- **Cost.** A remote workspace that fails to release keeps costing until its timeout.
- **Reachability.** A restricted URL, or a sandbox without a public route, cannot be used.
- **Strict URL rules.** An endpoint behind a path prefix is rejected, and so is a name like `localhost`; widening either is a security decision.
