# MySQL container resource

## Scope and decisions

Add `mysql()` to `@tinfra/containers` and an example, so the MySQL driver of `@tinfra/databases` is usable from `tinfra.config.ts` the way `postgres()` is. The maintainer asked for it explicitly. No new package, module or dependency: `mysql2` and the driver are already in the repository, and the resource is one file in the existing `resources/databases/` category, listed in the catalog index like `postgres`.

- Image `mysql:8.4` (pinned tag), port 3306, outputs `url`, `host`, `port`, `address`.
- Options: `database` (default `app`), `password` (default `tinfra`, the container listens on 127.0.0.1 for one session) and `migrate`. There is no `user` option: the account is `root`, the only one that may create the databases isolation needs.
- Readiness: `exec` of `mysqladmin ping -h 127.0.0.1`, over TCP because the init phase of the image only listens on a socket; the timeout is 120 s, since MySQL initializes slower than PostgreSQL.
- Example `examples/mysql`: the same shape as `examples/database` (introspect, then isolated tests), with `mysql2` in the migration and the tests. Needs Docker. Run by hand, like the other Docker examples.

**Risks.** The readiness command receives the password as an argument (visible inside the container only). The first start pulls `mysql:8.4`. The example's output depends on the generated schema being stable across MySQL versions; it is checked by `tinfra introspect db --check` against the same image.

## Phase 1: Resource and example

- [x] 1.1 `mysql()` with its unit test (defaults, URL encoding, TCP readiness, overrides) and the catalog conformance; export it from the package.
- [x] 1.2 `examples/mysql` and its `example:mysql` script; list it in `examples/README.md`.
- [x] 1.3 Verify: `verify:checks`, unit tests, `example:mysql` against Docker, consumer coverage of `mysql`.
