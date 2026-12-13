# Plan

## Scope and decisions

A repository can be organized in too many ways for fixed rules to describe it: one project or fifty, Go next to Node next to Rust, applications started by a Dockerfile, a Makefile or a script that fixes its own port. An assistant is good at that judgment and bad at what a program is good at: exact facts, validation, and checking that the result runs. So the work splits:

| The agent                                                                                                               | Tinfra                                                                                                        |
| ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Decides how each project starts, which port setting is the server's, which script is the real one, what depends on what | Reads the facts, validates the manifest, renders the configuration, starts it for real and says why it failed |

```ts
// scripts/tinfra-setup.ts: written by the agent, run once
import { inspect, plan, probe, write } from '@tinfra/kit';

const facts = await inspect('services/billing');
// facts: { classification: 'service', starts: [{ via: 'make run', buildsFirst: true }, { via: 'Dockerfile' }],
//          portSettings: [{ name: 'BASE_PORT', default: 3340 }, { name: 'DATABASE_MONGO_PORT', default: 27017 }],
//          requiredEnv: ['DATABASE_MONGO_HOST', 'DATABASE_MONGO_DB_NAME', 'ADMIN_API_TOKEN'], needs: ['mongo'] }

const manifest = plan()
  .container('mongo', { image: 'mongo:7', port: 27017 })
  .service('billing', {
    cwd: 'services/billing',
    command: ['./target/release/server'],
    env: {
      BASE_PORT: '{port}',
      DATABASE_MONGO_HOST: ref('mongo', 'host'),
      ADMIN_API_TOKEN: secret('ADMIN_API_TOKEN'),
    },
    ready: { type: 'http', path: '/health' },
  });

const result = await probe(manifest, { confirm: true }); // really starts it
if (!result.ok) console.log(result.problems); // missing variables, log tail, port diagnostics
else await write(manifest, 'tinfra.config.ts');
```

Decisions to approve (the first three were chosen by the maintainer):

1. **Facts and checks in Tinfra, judgment in the agent.** `inspect` never chooses; it returns what the files say, including every way to start and every port-like setting.
2. **The configuration is generated once and is then the developer's.** The agent's script is scaffolding, not infrastructure; `write` adds to an existing configuration or prints, and never regenerates it.
3. **One configuration per project plus a composition at the workspace root.** A project must be testable alone, with its own CI; the root composes them with prefixed names. (Chosen from a survey of a real workspace of about 50 independently versioned repositories checked out side by side, which cannot share one central configuration.)
4. **A manifest is data, not code.** The agent fills typed fields; `write` renders the TypeScript and escapes it. The agent cannot put arbitrary code into the configuration.
5. **`probe` is the centre.** Static reading cannot know everything: nested environment prefixes, an application that waits silently for its database, a script that ignores the port it is given. Starting it for real and reading what it reports is the reliable source, so `probe` gives structured, actionable problems and the agent iterates.
6. **Consent before running anything.** `probe` runs project code and an assistant can be steered by text in the repository, so it shows the exact commands and refuses to run without confirmation or an allow list.
7. **Secrets are never values.** `inspect` returns variable names; `write` renders `process.env` reads; `probe` redacts logs.
8. **The agent is reached through a library and a short Markdown guide.** An MCP server over the same functions is a thin layer for later and does not change the design.

This depends on `app-start-modes` (`{port}`, process group and release, `container({ build })`, `ready: started`) and feeds `project-add`, whose `tinfra add` is the first consumer of `inspect`.

## What a hand trial and a survey of a real workspace showed

Each finding is a requirement or a test below, so it stays checked:

| Finding                                                                                                                                                                     | Where it lands                                                                                    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Environment variable names in code do not match the real ones: a nested struct adds a prefix (`HOST` is really `DATABASE_MONGO_HOST`), and a bare `PORT` was the database's | `inspect` resolves prefixes; a probe's "required variables missing" list is the reliable source   |
| A server that cannot reach its database prints one `boot` line and listens on nothing                                                                                       | `probe` reports "nothing listens" with the end of the output and a dependency hint                |
| A launcher (`make run`, `npm run`) starts the server as a child; release hung for over 90 s and left it running                                                             | `app-start-modes` (process group, bounded release); `probe` has a hard deadline and cleans up     |
| Worker and server come from one binary; the worker has no port                                                                                                              | `ready: started` in `app-start-modes`; the manifest allows it                                     |
| Start scripts fix the port inside a shell command, chain a build, or use another runtime                                                                                    | `inspect` reports it; the agent chooses the underlying command                                    |
| Fewer than half of the Dockerfiles declare `EXPOSE`                                                                                                                         | `EXPOSE` is a hint in the facts, not the port                                                     |
| Most directories were libraries or plugin modules                                                                                                                           | `inspect` classifies them                                                                         |
| Compose files tied to one machine: host networking, fixed container names, machine-specific hosts and paths                                                                 | reported as facts about needed infrastructure, never imported as configuration                    |
| Configuration is loaded from a secrets manager unless it is left unconfigured, and a `.env` in the working directory is loaded without overriding existing variables        | `probe` runs with an explicit environment; the working directory is a decision shown to the agent |
| A database Tinfra has no resource for (only Postgres and Redis exist)                                                                                                       | `validate` says so and suggests the generic container                                             |

Edge cases that follow from the design (each has a test):

- **A repository can steer the agent.** Excerpts are short, truncated and marked untrusted; commands are shown and confirmed before they run.
- **Scope rule:** a binding that needs a database isolated per test cannot itself be session-scoped. Validation says what to change.
- **Names:** `^[a-z][a-z0-9-]*$`; `__proto__` and `constructor` rejected; ordering topological, cycles reported.
- **Paths:** relative to the project root; absolute paths and `..` rejected; Windows separators normalized.
- **Output:** keys sorted; atomic write; refuses if the file changed after it was read; the manifest carries a version, and `write` checks the installed `tinfra` supports what it renders.
- **Docker contexts:** `inspect` reports when `COPY` reaches outside the folder, which means the context is a parent directory.
- **Several ports on one service** (HTTP, gRPC, metrics): reported; `{port}` supplies one, the manifest rejects asking for more.
- **`localhost` can resolve to `::1`** while Tinfra probes `127.0.0.1`: `probe` says which address answered.
- **Slow starts and flaky starts:** `timeoutMs` is the agent's choice; a second pass is available to reduce a lucky first success.
- **Concurrent probes** share Docker and ports: a probe uses its own session and unique names.

Out of scope (each with its reason):

- **Sandboxing the agent's script.** It is arbitrary code with the developer's permissions; the guide says so.
- **A hard kill of a process that started a `service()` child.** It survives, as today. A probe that is interrupted or times out cleans up after itself, but a `kill -9` of the calling process still leaves processes; a separate change, `recover-services`, is recommended and not started here.
- **An MCP server.** A later thin layer over the same functions.
- **Environments (dev, CI, end-to-end).** `with` already redefines a resource per environment; the manifest does not model it yet.
- **A resource for MongoDB or other databases.** The generic container is enough to start.

## Target

```ts
// @tinfra/kit/inspect: read-only, bounded, structured
export function inspect(path: string, options?: InspectOptions): Promise<Facts>;
export interface Facts {
  readonly classification: {
    readonly kind: 'service' | 'library' | 'module' | 'unknown';
    readonly evidence: readonly string[];
  };
  readonly starts: readonly Start[]; // every way found, none chosen
  readonly portSettings: readonly {
    readonly name: string;
    readonly default?: number;
    readonly file: string;
  }[];
  readonly requiredEnv: readonly string[]; // names only
  readonly needs: readonly string[]; // infrastructure it appears to need
  readonly untrusted: readonly { readonly file: string; readonly excerpt: string }[];
}

// @tinfra/kit/manifest: data, validated, rendered
export function plan(): ManifestBuilder;
export function validate(manifest: Manifest): readonly Problem[];
export function write(manifest: Manifest, file: string): Promise<WriteResult>;
export interface Problem {
  readonly code: string;
  readonly message: string;
  readonly hint: string;
}

// @tinfra/kit/probe: starts it for real
export function probe(manifest: Manifest, options: ProbeOptions): Promise<ProbeResult>;
export interface ProbeOptions {
  readonly confirm?: boolean;
  readonly allow?: readonly string[]; // commands and images that may run without asking
  readonly only?: readonly string[];
  readonly deadlineMs?: number;
}
export type ProbeResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly problems: readonly (Problem & {
        readonly name: string;
        readonly logTail?: string;
      })[];
    };
```

The composition across projects needs a way to include one `Tinfra` project in another with a name prefix; its API is decided in phase 4 and shown for approval before it is written.

## Risks

- **A new package and a new public surface** (`@tinfra/kit`, the registry entry, its policy profile and its dependencies on `tinfra` and `@tinfra/runtime`). Each is shown for approval at phase 1.
- **`probe` runs project code and may call real external services** if the environment has real credentials; it starts with an explicit environment, shows what it will run and warns about credentials.
- **An agent can loop on `probe`** and rebuild images each time; Docker's cache helps and the guide says to inspect first.
- **Detectors age.** Each has fixture projects from real layouts, so a framework change is a failing test.
- **Two sources of truth** if the developer keeps editing the agent's script instead of the configuration: decision 2 and the guide say the configuration is the source.

## Phase 1: the package and `inspect`

**Tests:** per ecosystem a fixture project (Dockerfile with and without `EXPOSE`, Compose, Makefile, Node with several scripts, Go with nested environment prefixes, Python, Rust); classification of a library and a module; prefixes resolved; secrets absent; a symbolic link out of the root and a huge file bounded; nothing recognized.

- [x] 1.1 The package, its registry entry and policy profile (approval), and a bounded, root-confined file reader.
- [x] 1.2 The detectors and `inspect`.

## Phase 2: the manifest, validation and `write`

**Tests:** each rejection of the validation requirement; deterministic output; a secret never written; atomic write and the refusal when the file changed; adding to an existing chain and printing when the shape is not recognized; the rendered file type-checks.

- [x] 2.1 The manifest builder and `validate` with structured problems.
- [x] 2.2 `write` and its rendering.

## Phase 3: `probe`

**Tests:** refuses without confirmation or an allow list; a service that becomes ready; missing variables reported by name; a program that listens on nothing; the port open on another address; a deadline that releases everything; redaction of secret values in the output; by hand, a real Go service with a database container, as in the trial.

- [x] 3.1 The probe session, consent and deadline.
- [x] 3.2 The problems: missing variables, nothing listens, other address, exit status.

## Phase 4: composition across projects

**Tests:** two projects with the same binding name composed under prefixes; a clash after prefixing is an error naming both; one project runs alone.

- [x] 4.1 The include-with-prefix API for `Tinfra` (approval).
- [x] 4.2 The workspace configuration from the manifests of several projects.

## Phase 5: the guide for the agent

**Tests:** the guide's example script type-checks and runs against a sample project.

- [x] 5.1 A Markdown guide and the example script; `verify:checks`.
