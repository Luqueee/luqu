# Plan

## Scope and decisions

Writing `tinfra.config.ts` by hand means knowing how each application starts, which port it takes and which image its database uses, and the project's own files already say most of it. The goal is `tinfra add <path>`: it reads **one** project, shows what it found with the evidence, and declares it. A repository with several projects runs it once per project; a repository with one runs `tinfra add .`. Nothing scans the whole repository and guesses its layout: a monorepo can be organized in too many ways for that, and the second half of this work (`agent-kit`) is where an assistant handles those.

```text
$ tinfra add services/billing
billing  Go service    (go.mod, Makefile, Dockerfile)
  [1] container   Dockerfile, no EXPOSE; port candidates: BASE_PORT=3340, PORT=27017 (database?)   ← default
  [2] process     make run   (builds first; the server is started as a child)
Port: not chosen for you. Pick BASE_PORT? [y/N]
Write tinfra.config.ts? [Y/n]
```

**Detection is not in this change.** It is the `inspect` tool of `@tinfra/kit` (change `agent-kit`), which returns facts and no decisions; `tinfra add` is its first consumer and adds the choosing, the asking and the writing. This change starts once `agent-kit` phase 1 and `app-start-modes` are merged, because what it writes uses `{port}`, `container({ build })` and `ready: { type: 'started' }`.

What a hand trial and a survey of a large real workspace (about 50 repositories checked out side by side, Go, Node and Rust, 22 Dockerfiles) taught, and the decisions that follow:

- **A Dockerfile `EXPOSE` is not a reliable port: fewer than half of the Dockerfiles had one.** It is a hint, not the default evidence.
- **Port-like settings collide.** One Go configuration declared a `PORT` that was the database's and a `BASE_PORT` that was the server's; a detector that takes `PORT` would hand Tinfra's port to the database. Candidates are listed with their defaults and none is chosen by name.
- **Start scripts fix their port or chain a build.** `sh -c 'PORT=3330 … serve'`, `bun server.ts`, `pnpm build && node …`: passing `{port}` in the environment does nothing there. The report says so and offers the command the script runs.
- **Not everything is a service.** Most of the directories were libraries or plugin modules with no port. They are reported as such and declared as nothing.
- **Compose files for a machine are not portable.** Host networking, fixed container names and machine-specific paths and hosts make a binding that works on one box. Compose is a hint of what infrastructure a service needs, not configuration to import.
- **A `Makefile` is a source of how to start**, usually `build` then run, which is a launcher (see `app-start-modes`).

Decisions to approve:

1. **`tinfra add <path>`, one project at a time**, not a scan of the repository.
2. **Which way to start wins by how much the project declares:** a Compose service, then a Dockerfile, then the language manifest. The way not chosen is always shown, and `--run=local|container` picks it. With several Dockerfiles it lists them and asks.
3. **Interactive by default, `--yes` for scripts**, which declares high and medium confidence findings only.
4. **An existing `tinfra.config.ts` is patched**: new `.bind` calls go into the default-exported chain. Editing TypeScript is fragile, so an unknown shape changes nothing and prints what to add (see Risks).
5. **Read, never run.** It does not execute project code, install dependencies or call the network.
6. **The port is reported, not guessed** (the requirement above).
7. **Names:** the folder name, made unique with a suffix on a clash and reported; never overwriting a binding.

Out of scope (each with its reason):

- **Detection itself**, which belongs to `@tinfra/kit` so an assistant and `add` share one implementation.
- **Running the application to verify the binding.** `tinfra test --only=<name>` does that, and `add` ends by suggesting it.
- **Rewriting bindings that exist**, even when they look wrong.
- **Composing several projects into one workspace configuration**: see `agent-kit`.

## Target

```ts
// @tinfra/cli: the command, with the usual options
export function addProject(
  options: CommandOptions & {
    readonly path: string;
    readonly yes?: boolean;
    readonly run?: 'local' | 'container';
  },
): Promise<AddResult>;

export interface AddResult {
  readonly name: string;
  readonly chosen: 'process' | 'container' | 'none';
  readonly alternatives: readonly string[]; // ways to start it that were not chosen
  readonly wrote: boolean;
}
```

## Risks

- **Patching TypeScript needs a parser,** which `@tinfra/cli` does not depend on. The TypeScript compiler API (already a dev dependency of the repository) would be a new runtime dependency, approved separately when phase 2 starts. The safety net is a strict recognizer: the default export must be a call chain rooted at `tinfra` with only method calls; anything else prints instead of patching. If the dependency is refused, phase 2 degrades to printing.
- **A wrong detection writes a wrong binding.** Mitigated by the evidence, the confirmation and the confidence: a low-confidence finding is not written by `--yes`.
- **Reading project files is a trust boundary:** symlinks and huge files. Reads are bounded in size, stay under the project root and do not follow links out of it (the `inspect` tool owns this).

## Phase 1: report and write a new file

**Tests:** a fixture project per case (Dockerfile only, Dockerfile and manifest, Compose service, several Dockerfiles, a library, nothing recognized); the report lists evidence, confidence and the alternative; `--run` picks the other way; `--yes` skips the question; a fresh project gets a `tinfra.config.ts` that type-checks; nothing recognized changes no file.

- [x] 1.1 `tinfra add` and `addProject` in `@tinfra/cli` (usage, parse, command, README), consuming `@tinfra/kit/inspect`; API report with approval.
- [x] 1.2 The choice rule, the report and the rendering of one binding to TypeScript.

## Phase 2: patching an existing file

**Tests:** a chain with `use` and `bind` gains a binding and keeps the rest byte for byte; a taken name gets another one (the same project added twice gets two); an unrecognizable default export changes nothing and prints.

- [x] 2.1 The chain recognizer and the insertion (dependency approval for the TypeScript parser).
- [x] 2.2 The fallback print; `verify:checks` and a run of `add` followed by `tinfra test --only=<name>` on a sample project.

## As built

`add` reuses `write` of `@tinfra/kit` for phase 2: it extends a chain with a text recognizer, so no TypeScript parser dependency was needed. Compose is reported, not chosen; a process with no port evidence is `started`; see the spec.
