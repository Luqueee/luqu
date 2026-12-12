# @luqu/cli

The command implementation used on demand by the `luqu` package. Install `luqu`
to get the public command, or run it with `npx`, `pnpm dlx` or `bunx`. The same
package manager fetches the matching CLI and installs the demo dependencies.
The alpha is not published yet; registry commands are available only after release.
Once published, use `npx luqu@alpha create demo` to try it, or install `luqu`
in a project and use `npx luqu add .`. See the [root README](../../README.md)
for installation, package-manager alternatives and `package.json` scripts.

- `luqu create demo` creates a new `luqu-demo` project and runs its example.

- `luqu add <path> [--yes] [--run=local|container]` reads one project (it never runs its code), says what it recognizes and why, and declares it in `luqu.config.ts` after you confirm. A Dockerfile wins over the language's start script; the other way is shown and `--run` picks it. Where the port is not evidence (several settings, or a script that fixes it) it is listed, not guessed, and the binding is only started. An existing configuration is extended, never replaced; a name already bound gets a suffix. `--yes` writes only what it is sure of.
- `luqu discover-web` prints static route evidence and limitations as JSON for review; it does not change the contract or start the application.
- `luqu generate [name] [--type web] [--output <path>] [--check]` plans configured source and local resource/importer generators (including Compose); when exactly one supported web route adapter is detected, it also generates its static evidence model. `--check` stays local and offline.
- `luqu test [--runner=vitest|node:test] [--only=<binding>,...] [--generate] [--type web] [--output <path>] [file...]` checks local generated artifacts before acquiring resources; `--generate` runs the project plan first.
- `luqu introspect <name> [--check]` writes the typed schema of a database binding; introspection is explicit and is not part of project generation or offline checks.
- `luqu compose <name> <file>... [--output <path>] [--check]` writes the typed outline of Compose services without starting them. `--output` selects its output root; without it the historical `.luqu` root is used. This standalone command does not load `luqu.config.ts`.
- `luqu clean` removes the containers that runs which ended without cleaning up (a `kill -9`, a lost CI runner) left behind, and says how many. A session does the same when it starts; the Docker engines also remove their containers within seconds of a kill through a reaper.

For project generation (`luqu generate` and `luqu test --generate`), the output root can be set with `Object.assign(project, { output: 'generated' })`; `--output <path>` overrides it for generation, checks and clients running under `luqu test`. Direct sessions use the project setting. Without either setting, existing generator paths remain unchanged.

`luqu add` previews what it will write in the directory where you run it. If neither `.env` nor `.env.example` exists there, `add` creates `.env.example` with blank entries for detected required variables not supplied by Luqu. If the template already exists, `add` offers to append only missing names; `--yes` leaves an existing template alone. Luqu does not load the template or write to `.env`.

On an interactive color terminal, move through the choices with `↑` and `↓`, press Enter to select, or Ctrl+C to cancel. A plain terminal or `NO_COLOR` uses typed answers instead.

It reports with levels, as plain text without a terminal or with `NO_COLOR`; an error prints its message only, and `luqu --verbose <command>` adds the stack and causes, and the lines an image build prints (`luqu test` shows its steps — “Building api…”, “Built api in 1.8 s” — without them). `vitest` is an optional peer dependency, needed only for `luqu test` with the default runner.

For programmatic generation, checking, testing and cleanup, import `generateProjects`, `checkProjects`, `testProjects` and `cleanProjects` from `luqu/project`. `@luqu/cli` adapts these operations to the terminal; use `@luqu/kit` for programmatic project setup.

### A reviewed web model

Declare a JSON input in a source-backed binding, for example:

```ts
luqu.bind('site', external({ url: 'http://localhost:3000' }), {
  source: { kind: 'web', path: 'web-contract.json' },
});
```

`web-contract.json` is explicit project data, not a crawl:

```json
{
  "version": 1,
  "protocol": "web",
  "pages": [
    {
      "id": "home",
      "path": "/",
      "provenance": { "kind": "declared", "source": "web-contract.json" },
      "elements": [
        {
          "id": "login",
          "provenance": { "kind": "declared", "source": "web-contract.json" },
          "locator": { "by": "role", "role": "button", "name": "Log in" }
        }
      ]
    }
  ]
}
```

`luqu generate site` writes `.luqu/site/web.ts` and its ownership manifest. Import `web.home.elements.login` to use the typed locator with `luqu/web`; removing it from the input removes it from the type. `luqu generate site --check` reports drift without writing or starting the application. Unknown facts can use `opaque` instead of `locator`; they and static or observed facts are retained as evidence, not made into declared expectations. The manifest refuses replacement of handwritten or edited files.

To review static route findings, run `luqu discover-web` from the application
directory. Copy selected `routeEvidence` entries into the JSON contract; they
remain evidence, not declarations. To compare one with a declared page route,
add a `routeAssociations` entry containing the page's `pageId` and the
evidence's `subject` and provenance `source`. Set the page's `route` explicitly,
for example `{ "pattern": "/users/:id", "parameters": ["id"] }`.
Generation exposes conflicts and unmatched or ambiguous evidence in
`routeDiagnostics`; it never updates declared routes from discovery.

The static subset covers Next.js App Router and React Router v7 Framework route
files/configuration. Unsupported or dynamically computed routing, rewrites and
custom roots are reported as incomplete rather than inferred. A declared route
does not prove runtime reachability or authentication state; browser observation
does not include requests made on the server while rendering SSR pages.

With one supported Next.js App Router or React Router v7 Framework target and
no configured web source, `luqu generate` writes the route evidence model to
`.luqu/web-discovery/` by default (the configured or CLI output root takes precedence).
It does not promote discovered routes to declared pages or start the app. `--type web` selects
web discovery but not among multiple targets; ambiguous detection fails and asks for an explicit
web contract.

### Consent-based runtime observation

A web source may omit `path` when its binding is a direct Luqu `service` with an
explicit `command`, `cwd`, fixed `port`, HTTP readiness check, and explicit
`driver: 'playwright'` or `driver: 'puppeteer'`.
Declare it as `source: { kind: 'web', driver: 'playwright' }` (or use
`driver: 'puppeteer'`). Luqu exposes only execution metadata through
`webBinding`; it does not expose environment values or evaluate resource
factories to discover it.
The CLI starts only that
selected service after interactive consent, then uses a dedicated browser with
a deadline. The consent notice shows the command, working directory, port,
target, deadline, effects, and that accessibility-tree evidence is filtered in
memory and not persisted. Declining or running non-interactively fails closed.

`luqu test --generate` requests this observation before running tests.
Ordinary `luqu test` can reuse saved observation artifacts without regenerating
or observing again when their manifest, file and contract hashes are consistent
and verifiable static route evidence still matches. It warns that application
or service changes and the live state have not been verified. Missing, edited,
inconsistent or locally stale artifacts fail before test resources start.
The existing manifest does not fingerprint all application or configuration
inputs; this check cannot establish that the saved observation is current.

`luqu generate --check` stays offline: static evidence can be checked, while
live-only evidence is reported as unknown rather than stale. No
`web-contract.json` is needed for this path; the explicit JSON contract above
remains the reviewed-input option.
