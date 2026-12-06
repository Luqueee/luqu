# @luqu/cli

The `luqu` command. Install it next to `luqu` in a project that has a `luqu.config.ts`:

- `luqu generate [name] [--check]` discovers the sources of the config and writes their contracts.
- `luqu test [--runner=vitest|node:test] [--only=<binding>,...] [file...]` acquires the resources once and runs the tests.
- `luqu introspect <name> [--check]` writes the typed schema of a database binding.
- `luqu compose <name> <file>... [--check]` writes the typed outline of Compose services.
- `luqu clean` removes the containers that runs which ended without cleaning up (a `kill -9`, a lost CI runner) left behind, and says how many. A session does the same when it starts; the Docker engines also remove their containers within seconds of a kill through a reaper.

It reports with levels, as plain text without a terminal or with `NO_COLOR`; an error prints its message only, and `luqu --verbose <command>` adds the stack and causes, and the lines an image build prints (`luqu test` shows its steps — “Building api…”, “Built api in 1.8 s” — without them). `vitest` is an optional peer dependency, needed only for `luqu test` with the default runner.

The same commands are available from code: `generateProjects`, `checkProjects`, `testProjects` and `cleanProjects`.
