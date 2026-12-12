---
title: Example projects
description: Choose an executable example by the dependency or behavior you want to test.
---

Run `bun install --frozen-lockfile` at the repository root with Node 24 and Bun 1.4.2 available. Run the `example:` scripts there, not inside the individual projects. The linked directories contain the configuration, tests and supporting files.

## Local services

- [Object](https://github.com/Luqueee/luqu/tree/main/examples/object) — `bun run example:object`. Follow a borrowed URL into a child process and compare per-test scratch paths with a shared admin ID.
- [HTTP](https://github.com/Luqueee/luqu/tree/main/examples/http) — `bun run example:http`. Assert a typed success and a declared error against the users service.
- [Node test](https://github.com/Luqueee/luqu/tree/main/examples/node-test) — `bun run example:node-test`. Receive the same kind of dependencies without Vitest.
- [Kit](https://github.com/Luqueee/luqu/tree/main/examples/kit) — [copy and probe the greeter](/docs/guides/kit/). This writes a configuration; use a scratch directory.

## Docker projects

Start the Docker daemon first. Allow time for the initial image pulls. Use a disposable checkout: Compose and schema scripts clean up their example `.luqu` directory.

- [Containers](https://github.com/Luqueee/luqu/tree/main/examples/containers) — `bun run example:containers`. Share Postgres between a service and its tests.
- [Compose](https://github.com/Luqueee/luqu/tree/main/examples/compose) — `bun run example:compose`. Generate and check bindings before running the stack. Requires the Compose plugin.
- [Postgres](https://github.com/Luqueee/luqu/tree/main/examples/database) — `bun run example:database`. Inspect the generated schema and test isolated data.
- [MySQL](https://github.com/Luqueee/luqu/tree/main/examples/mysql) — `bun run example:mysql`. Repeat introspection and isolation on MySQL 8.
- [Cache](https://github.com/Luqueee/luqu/tree/main/examples/cache) — `bun run example:cache`. Exercise the key-value client across Redis, Valkey and Dragonfly.
- [Go checkout](https://github.com/Luqueee/luqu/tree/main/examples/go-checkout) — `bun run example:go-checkout`. Install Go too. Lose a billing reply after commit, retry, and check that only one invoice and one order exist. Use `bun run example:go-checkout:go-test` for the Go test path alone.

## Browser and workspace fixtures

These use separate setup instructions; the root examples do not install their application dependencies or build their machine images.

- [Next.js](https://github.com/Luqueee/luqu/tree/main/examples/next-ssr) and [React Router](https://github.com/Luqueee/luqu/tree/main/examples/react-router-ssr) — follow the standalone README to install locally packed packages and Chromium. Compare a reviewed generated model with a real SSR page.
- [Observed SSR](https://github.com/Luqueee/luqu/tree/main/examples/observed-ssr) — inspect the saved observation beside `home.test.ts`. This is a fixture for [browser discovery](/docs/guides/browser/), not a root example script.
- [OCI workspace](https://github.com/Luqueee/luqu/tree/main/examples/oci-workspace-http) — prepare the executable and input file described in the README. Compare local execution with the Linux KVM run using the same HTTP assertions. See [workspace requirements](/docs/guides/workspaces/).
