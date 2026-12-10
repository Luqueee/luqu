# compose

The infrastructure of a project described by a Docker Compose file (ADR 0013).

- `compose.yaml` is plain Compose: `luqu.config.ts` reads it with `compose('./compose.yaml', { name: 'stack' })` and every service becomes a binding of the same name. Reading never starts anything.
- A session starts the whole stack with the real `docker compose` (project `luqu-<session>`, `up --wait`) and removes it with `down -v` when it ends, even if a test fails. Host ports are always random, so parallel sessions never collide.
- Each service offers `host` and, when it publishes ports, `port` (the first) and `port<container>`.
- For typed names, a single `compose.yaml` generates `.luqu/compose/infra.ts` with `luqu generate`; multiple files or a different output identity use `compose(files, { name: 'stack' })`, which writes `.luqu/stack/infra.ts`. The explicit `luqu compose <name> <files...>` command remains available, and `--check` compares without writing.
- Needs Docker with Compose and pulls `redis:7` and `busybox:1.36` the first time. It is not part of CI; run it by hand.

```sh
bun run example:compose   # at the repository root
```
