# Plan

## Scope and decisions

Writing `luqu.config.ts` by hand means knowing how each application starts, which port it listens on and which image its database uses, all of which the project's own files already say. The goal is `luqu init`: it reads those files, shows what it found with the evidence, and writes the bindings.

```text
$ luqu init
Found:
  api   Python / FastAPI   (pyproject.toml: fastapi, uvicorn)
        command: uvicorn app.main:app --port {port}      port: argument --port   confidence: high
  db    Postgres           (docker-compose.yml: postgres:16)
  web   Dockerfile         (EXPOSE 3000)
        container({ build: { context: '.' }, port: 3000 })
Write luqu.config.ts? [Y/n]
```

This depends on `app-start-modes` (the `{port}` placeholder and `container({ build })`): the bindings `init` writes use them, and its phases start once those are merged.

Decisions to approve (the first three were chosen by the maintainer; the rest follow from them):

1. **First detectors:** Dockerfile (`EXPOSE`), Docker Compose, Node (`package.json`), Go (`go.mod`) and Python (`pyproject.toml`, `requirements.txt`). Java and Rust are a later addition: each detector is one function, so adding one is local.
2. **Interactive by default, `--yes` for scripts.** It lists, asks, then writes. Never writes without a list the developer saw, unless `--yes`.
3. **An existing `luqu.config.ts` is patched**, not replaced: new `.bind` calls are added to the default-exported chain. Editing TypeScript automatically is fragile, so the safety net is strict: unknown shape means change nothing and print what to add (see Risks).
4. **Read, never run.** Detection reads files only. It does not run `npm install`, import the project's code or call the network.
5. **The port is the hard part, so it is reported honestly.** Evidence that says how the port is taken (a Dockerfile `EXPOSE`; `--port`, `PORT` or `ADDR` read in the code) becomes `{port}` or `port`; nothing found keeps the port the code declares with a TCP readiness check. Luqu never invents an HTTP path for readiness.
6. **Names.** `api`, `db`, `web`, `cache`; on a clash the next free name (`api2`), reported, never overwriting a binding.
7. **A report, not a guess.** Each finding carries its evidence files and a confidence (`high`, `medium`, `low`). `low` is listed and not written unless the developer picks it.

Out of scope (each with its reason):

- **Running the application to verify the binding.** `luqu test --only=<name>` already does that, and `init` ends by suggesting it.
- **Java, Rust and other ecosystems** in the first version.
- **Monorepos with several applications per language.** The first version scans the project root and one level of subfolders, and names each by folder.
- **Rewriting bindings that exist**, even when they look wrong.

## Target

```ts
// @luqu/cli/init: detection is pure over a view of the files, so it is tested without a disk
export interface ProjectFiles {
  list(dir: string): Promise<readonly string[]>;
  read(path: string): Promise<string | undefined>;
}

export interface Finding {
  readonly name: string; // proposed binding name
  readonly kind: 'service' | 'container' | 'database' | 'cache';
  readonly evidence: readonly string[]; // files that support it
  readonly confidence: 'high' | 'medium' | 'low';
  readonly port: 'placeholder' | 'exposed' | 'fixed' | 'unknown';
  readonly binding: Binding; // what to write, as data
}

export type Detector = (files: ProjectFiles, dir: string) => Promise<readonly Finding[]>;

// @luqu/cli: the command, with the usual options
export function initProject(
  options?: CommandOptions & { readonly yes?: boolean },
): Promise<readonly Finding[]>;
```

`Binding` is data (`{ kind: 'service', command, env, ready }`), rendered to TypeScript in one place, so a detector never builds source text and the output is uniform.

## Risks

- **Patching TypeScript.** Adding to a chain needs a parser; the CLI does not depend on one. The proposal needs a dependency (the `typescript` compiler API, already a dev dependency of the repository) in `@luqu/cli`, approved separately when phase 3 starts. The safety net is a strict recognizer: the default export must be a call chain rooted at `luqu`, with every call a method; anything else prints instead of patching. If the dependency is refused, phase 3 degrades to printing, which is the other choice offered.
- **A wrong detection writes a wrong binding.** Mitigated by showing the evidence, asking before writing and marking confidence; a low-confidence finding is not written by default.
- **Reading project files is a trust boundary**: a symlink or a huge file. Reads are bounded in size, stay under the project root and do not follow links out of it.
- **Detectors age.** Frameworks change their commands. Each detector has fixture tests of a real minimal project, so a change is a failing test.

## Phase 1: detection

**Tests:** per detector, a fixture project in memory: Dockerfile with and without `EXPOSE`; Compose with Postgres and Redis; Node with `start` and with only `dev`; Go with `os.Getenv("PORT")` and with a fixed `:8080`; Python with FastAPI, Flask and neither; nothing recognized; a name clash; confidence and evidence on each.

- [ ] 1.1 `ProjectFiles`, `Finding`, `Detector` and the file reader (bounded, root-confined).
- [ ] 1.2 The five detectors and the root-plus-one-level scan.

## Phase 2: report and write

**Tests:** the binding data renders to the expected TypeScript; the report lists evidence and confidence; a fresh project gets a `luqu.config.ts` that type-checks; `--yes` and the confirmation; nothing recognized changes no file.

- [ ] 2.1 Render `Binding` to TypeScript and the imports it needs.
- [ ] 2.2 `luqu init` and `initProject` in `@luqu/cli` (usage, parse, command, README), API report with approval.

## Phase 3: patching an existing file

**Tests:** a chain with `use` and `bind` gains a binding and keeps the rest byte for byte; a taken name is replaced by a free one; an unrecognizable default export changes nothing and prints; a second `init` adds nothing it already added.

- [ ] 3.1 The chain recognizer and the insertion (dependency approval for the TypeScript parser).
- [ ] 3.2 The fallback print; `verify:checks` and a run of `init` followed by `luqu test --only=<name>` on a sample project.
