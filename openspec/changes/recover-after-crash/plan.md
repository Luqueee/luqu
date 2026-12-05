# Plan

## Scope and decisions

Today a clean exit, a failed test and Ctrl+C all release what a session created. A hard kill (`kill -9`, the OOM killer, a CI runner that vanishes, a crashed laptop) does not: the containers keep running with their published ports, and nothing ever removes them. They are already labelled `luqu.session` and `luqu.resource`, but the label only names a session that no longer exists, so nobody can tell a leftover from a container of a run in progress.

```text
luqu test  --kill -9-->  container luqu.session=7f3a… keeps running, and the next run cannot tell it is dead
```

The goal: the next Luqu run on the same machine removes what dead runs left, and a command does it on request. No daemon, no sidecar container.

Decisions to approve:

1. **Ownership label.** Every container carries `luqu.owner=<host>:<pid>:<started>`, written once per session. `started` is the start time of the process (the field that tells a live pid from a reused one). A container is a leftover only when its owner is on this host, the pid is gone or its start time differs. Anything else is left alone: another host, no `luqu.owner` (a container from before this change), a live owner, or a start time that cannot be read.
2. **Sweep at session start, not a reaper container.** `withSession` removes the leftovers before it acquires anything, ignoring failures like the database sweep does. A Ryuk-style container (testcontainers' reaper) also cleans when no one runs Luqu again, but needs the Docker socket mounted into it, a pulled image and a connection to keep alive; the `testcontainers` engine already has it, and the Docker CLI and API engines would not. Alternative if you prefer it: a reaper for those engines too.
3. **Port.** `ContainerRuntime` gains two methods: `list(key)` returns the id and value of every container carrying that label, running or not, and `removeAll(ids, { signal })` removes them, skipping those already gone. The conformance suite and the three engines implement them.
4. **`luqu clean`.** The same sweep as a command, reporting what it removed, so a developer can run it by hand or in CI after a cancelled job.
5. **No new option.** The sweep is always on; a failure never fails the session. If someone needs to turn it off, that is a later change.

Out of scope (each with its reason):

- **Child services.** `service()` processes survive a hard kill of their parent. Killing them later means trusting a pid and a start time to hit the right process group, which is riskier than removing a container by label; the README already says Luqu does not own arbitrary descendants. A follow-up can record them in a journal.
- **Databases on an external server.** An isolated copy `luqu_<session>_*` on a server Luqu did not start is dropped by the sweep of its own session; after a crash it stays until dropped by hand. Databases inside a container die with it, which is the usual case.
- **Another host or a remote Docker.** Containers owned by another host are never touched.
- **Containers from before this change** have no `luqu.owner` and are never touched.

## Target

```ts
// @luqu/runtime/containers
export interface ContainerRuntime {
  run(spec: ContainerSpec, options: { readonly signal: AbortSignal }): Promise<RunningContainer>;
  listByLabel(label: { readonly key: string; readonly value: string }): Promise<readonly string[]>;
  /** Containers, running or not, that carry the label `key`, with the value it has on each. */
  list(key: string): Promise<readonly { readonly id: string; readonly value: string }[]>;
  /** Removes the containers; an id that is already gone is not an error. */
  removeAll(ids: readonly string[], options: { readonly signal: AbortSignal }): Promise<void>;
}
```

```ts
// @luqu/runtime/execution: who owns a session, and whether that owner is still alive
export interface Owner {
  readonly host: string;
  readonly pid: number;
  readonly started: string;
}
export function currentOwner(): Owner;
export function formatOwner(owner: Owner): string; // `host:pid:started`
export function parseOwner(value: string): Owner | undefined;
/** `false` only when the owner is on this host and provably gone; anything unknown counts as alive. */
export function isGone(owner: Owner): boolean;
```

```ts
// the sweep: what a dead run left behind
export async function reapOrphans(
  runtime: ContainerRuntime,
  options: { readonly signal: AbortSignal },
): Promise<readonly string[]> {
  const labelled = await runtime.list('luqu.owner');
  const orphans = labelled.filter(({ value }) => {
    const owner = parseOwner(value);
    return owner !== undefined && isGone(owner);
  });
  await runtime.removeAll(
    orphans.map(({ id }) => id),
    options,
  );
  return orphans.map(({ id }) => id);
}
```

```ts
// withSession, before acquiring anything
const containers = options.capabilities?.containers;
if (containers)
  await reapOrphans(containers, { signal: AbortSignal.timeout(10_000) }).catch(() => {});
```

```text
$ luqu clean
✔ Removed 2 containers left by runs that ended without cleaning up
```

`started` comes from `/proc/<pid>/stat` on Linux and from `ps -o lstart= -p <pid>` elsewhere; if neither answers, `isGone` is `false`, so nothing is removed on a guess.

## Risks

- **A wrong "gone" verdict removes a live container.** That is why the verdict needs the same host, a pid that does not exist or a different start time, and the label written by this version. The unit tests cover a reused pid and an owner on another host.
- **A slow Docker daemon delays every session.** The sweep has a 10 s deadline and its failure is ignored; it costs one `list` call when there is nothing to remove.
- **Two engines share one Docker daemon with different hosts** (a VM, a remote `DOCKER_HOST`): the host in the label keeps them apart.

## Phase 1: ownership and the port

**Tests:** `parseOwner` and `formatOwner` round-trip; `isGone` for this very process, a pid that does not exist, a reused pid (a different start time), another host and an unreadable start time; the conformance suite for `list` and `removeAll` against the Docker CLI, the Docker API and testcontainers.

- [ ] 1.1 `Owner`, `currentOwner`, `formatOwner`, `parseOwner` and `isGone` in `@luqu/runtime`, with their tests.
- [ ] 1.2 `luqu.owner` label next to `luqu.session` in the container provider.
- [ ] 1.3 `list` and `removeAll` in the port, the three engines and the conformance suite (API reports and registry, with approval).

## Phase 2: the sweep

**Tests:** a container labelled with a dead owner is removed at the next session start and one labelled with this process is not; a failing `list` does not fail the session; a real kill, checked by hand with `kill -9` on a run that holds a Postgres container, and `docker ps` before and after.

- [ ] 2.1 `reapOrphans` and its call in `withSession`.
- [ ] 2.2 Tests and the manual `kill -9` check against Docker.

## Phase 3: `luqu clean`

**Tests:** the command removes what is left and says how many; with nothing left it says so; an engine that cannot list reports the error.

- [ ] 3.1 `luqu clean` in `@luqu/cli` (usage text, parse, command and README).
- [ ] 3.2 Tests, examples and `verify:checks`.
