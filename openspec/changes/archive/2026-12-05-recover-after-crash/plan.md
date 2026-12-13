# Plan

## Scope and decisions

Today a clean exit, a failed test and Ctrl+C all release what a session created. A hard kill (`kill -9`, the OOM killer, a CI runner that vanishes) does not: the containers keep running with their published ports, and nothing ever removes them. The goal is that **no container a session started stays alive after the process that owns it is gone**, however it died.

```text
tinfra test  --kill -9-->  container tinfra.session=7f3a… keeps running, forever
```

Two layers, because a single one always has a hole:

- **A reaper (primary).** A small container that watches a TCP connection from the Tinfra process. When the process dies the operating system closes the connection and the reaper removes what the session started, within seconds, even if nobody runs Tinfra again. This is how Testcontainers' Ryuk works, and the Testcontainers engine already has it.
- **A sweep at session start (safety net).** If the reaper itself was killed, could not start, or was turned off, the next session (or `tinfra clean`) removes the containers whose owner process is gone.

Checked by hand before writing this plan (Docker 29, `testcontainers/ryuk:0.14.0`, the image the Testcontainers engine already pulls): a container labelled `tinfra.session=X`, the Ryuk container with `docker.sock` mounted and a client that connected to its port 8080 and sent `label=tinfra.session=X\r\n` (Ryuk answered `ACK`). After `kill -9` on the client the container was removed after 4 s (3 s reconnection timeout) and the reaper removed itself.

Decisions:

1. **A reaper for the Docker CLI and API engines.** One reaper container per Tinfra process, started on the first `run`, with the image `testcontainers/ryuk:0.14.0` pinned. The engine registers the session's label with it **before** starting the first container of that session, so there is no window. The Testcontainers engine already has Ryuk; a conformance check proves it for all three engines.
2. **If the reaper cannot start, the session fails**, with the reason (usually the Docker socket path). `docker({ reaper: false })` opts out where the socket cannot be mounted; then only the safety net applies. Alternative: start without it and warn. The first is stricter, which is what "never left alive" asks for.
3. **The safety net.** Every container carries `tinfra.owner=<host>:<pid>:<started>`; a session removes, before acquiring anything, those whose owner is on this host and is provably gone (pid missing or a different start time). Never a container of another host, without the label, with a live owner or an unreadable start time. A failure of the sweep never fails the session.
4. **Port changes.** `ContainerSpec` gains `binds` (host path to container path; the reaper needs the socket), and `ContainerRuntime` gains `list(key)` and `removeAll(ids)` for the sweep. The conformance suite and the three engines implement them.
5. **`tinfra clean`.** The sweep on request, reporting how many containers it removed.

What "never" cannot cover, said plainly: if the Docker daemon or the machine dies, containers die with it (nothing is left running); a hung but alive Tinfra process is not a crash and keeps its containers; Docker itself killing the reaper leaves the safety net to clean up at the next run.

Out of scope (each with its reason):

- **Child services.** `service()` processes survive a hard kill of their parent. Killing them later means trusting a pid and a start time to hit the right process group, which is riskier than removing a container by label; the README already says Tinfra does not own arbitrary descendants. A follow-up can record them in a journal.
- **Databases on an external server.** An isolated copy `tinfra_<session>_*` on a server Tinfra did not start is dropped by the sweep of its own session; after a crash it stays until dropped by hand. Databases inside a container die with it, which is the usual case.
- **Another host or a remote Docker** for the sweep: containers owned by another host are never touched.

## Target

```ts
// @tinfra/containers: one reaper per process, shared by the Docker CLI and API engines
export interface Reaper {
  /** Asks the reaper to remove every container that carries this label once this process is gone. */
  watch(label: { readonly key: string; readonly value: string }): Promise<void>;
}

export async function startReaper(
  runtime: ContainerRuntime,
  options: { readonly socket: string; readonly signal: AbortSignal },
): Promise<Reaper> {
  const container = await runtime.run(
    {
      image: 'testcontainers/ryuk:0.14.0',
      ports: [8080],
      binds: { [options.socket]: '/var/run/docker.sock' },
      env: { RYUK_RECONNECTION_TIMEOUT: '3s' },
      labels: {},
    },
    { signal: options.signal },
  );
  const connection = net.connect(container.ports[8080], container.host); // closing it, by dying or not, arms the reaper
  const reply = once(connection, 'data');
  return {
    async watch({ key, value }) {
      connection.write(`label=${key}=${value}\r\n`);
      if (String(await reply) !== 'ACK\n')
        throw new Error('The reaper did not acknowledge the label');
    },
  };
}
```

```ts
// docker(): the reaper is asked before the first container of a session exists
export function docker(options: { readonly reaper?: boolean } = {}): ContainerPlugin {
  const runtime = createRuntime();
  let reaper: Promise<Reaper> | undefined;
  return {
    capability: 'containers',
    async run(spec, run) {
      if (options.reaper !== false) {
        reaper ??= startReaper(runtime, {
          socket: dockerSocket(),
          signal: AbortSignal.timeout(60_000),
        });
        await (
          await reaper
        ).watch({ key: 'tinfra.session', value: spec.labels['tinfra.session'] ?? '' });
      }
      return runtime.run(spec, run);
    },
    listByLabel: (label) => runtime.listByLabel(label),
    list: (key) => runtime.list(key),
    removeAll: (ids, remove) => runtime.removeAll(ids, remove),
  };
}
```

```ts
// the safety net, @tinfra/runtime
export async function reapOrphans(
  runtime: ContainerRuntime,
  options: { readonly signal: AbortSignal },
) {
  const orphans = (await runtime.list('tinfra.owner')).filter(({ value }) => {
    const owner = parseOwner(value);
    return owner !== undefined && isGone(owner); // false when anything is unknown
  });
  await runtime.removeAll(
    orphans.map(({ id }) => id),
    options,
  );
  return orphans.map(({ id }) => id);
}
```

```text
$ tinfra clean
✔ Removed 2 containers left by runs that ended without cleaning up
```

`dockerSocket()` reads `DOCKER_HOST` and the active Docker context, and falls back to `/var/run/docker.sock`; `started` for the owner comes from `/proc/<pid>/stat` on Linux and `ps -o lstart= -p <pid>` elsewhere.

## Risks

- **Mounting the Docker socket into a container gives that container control of the daemon.** Ryuk is the same image the Testcontainers engine already runs for everyone who uses it, pinned by version. `reaper: false` is the opt-out.
- **The socket path differs** (Docker Desktop, rootless, Podman). If the path cannot be found the session fails with a message naming `DOCKER_HOST` and the opt-out.
- **A second container per process** and a pull of the Ryuk image the first time (about 10 MB); a few hundred milliseconds when the image is present.
- **A wrong "gone" verdict in the sweep removes a live container.** The verdict needs the same host, a missing pid or a different start time, and the label of this version; the unit tests cover a reused pid and another host.

## Phase 1: the reaper

**Tests:** the conformance suite gains a check that kills a child process holding a labelled container and expects it gone within a deadline, for the CLI, API and Testcontainers engines; `watch` rejects when Ryuk does not answer `ACK`; a session fails with a clear message when the reaper cannot start and does not with `reaper: false`; by hand, `kill -9` on a `tinfra test` that holds Postgres, with `docker ps` before and after.

- [x] 1.1 `binds` in `ContainerSpec` and in both Docker engines; `dockerSocket()`.
- [x] 1.2 `startReaper`, the `reaper` option of `docker()`, and its use before the first container (API reports and registry, with approval).
- [x] 1.3 The kill conformance check for the three engines and the manual `kill -9` check.

## Phase 2: the safety net

**Tests:** `parseOwner` and `formatOwner` round-trip; `isGone` for this process, a missing pid, a reused pid, another host and an unreadable start time; a container labelled with a dead owner is removed at the next session start and one with this process is not; a failing `list` does not fail the session.

- [x] 2.1 `Owner`, `currentOwner`, `formatOwner`, `parseOwner`, `isGone` and the `tinfra.owner` label.
- [x] 2.2 `list` and `removeAll` in the port, the three engines and the conformance suite.
- [x] 2.3 `reapOrphans` and its call in `withSession`.

## Phase 3: `tinfra clean`

**Tests:** the command removes what is left and says how many; with nothing left it says so; an engine that cannot list reports the error.

- [x] 3.1 `tinfra clean` in `@tinfra/cli` (usage text, parse, command and README).
- [x] 3.2 Tests, examples and `verify:checks`.
