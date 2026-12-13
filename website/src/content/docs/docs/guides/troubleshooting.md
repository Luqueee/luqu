---
title: Diagnose a failed test run
description: Diagnose Tinfra test failures involving configuration, service startup, HTTP validation, artifact drift, isolation and cleanup.
---

Start from the project directory and narrow the failure to one test:

```sh
tinfra --verbose test path/to/file.test.ts
```

Read the first failure and any cleanup failure separately: a cleanup error can be important without being the cause of the test failure. Redact environment values, request headers and application logs before sharing output.

## Configuration and runners

- **No outputs or runner context.** Use `tinfra test` instead of starting Vitest directly. Default-export the project, import the runner in the test file and match the CLI runner to the adapter.
- **A callback cannot see a binding.** Check its `needs`, spelling, the selected project and `--only`. A service reading a database URL does not inject the database into every test.
- **A cycle prevents startup.** Trace `ref` edges back to the first repeated binding. Move shared inputs into a separate dependency rather than adding a delay.

## Startup and readiness

First distinguish a process exiting from a process that never becomes ready. If it exits, inspect the command, working directory, required environment and application logs. If it stays up but times out, check whether it listens on the allocated port and whether the health path responds without login. A running container is not proof of readiness.

For Docker, check `docker info`, image availability and, for Compose, `docker compose version`. For SSH, verify the host alias and remote Docker access from the same user account as the test. A remote container cannot reach a laptop service at its own `localhost`.

## Unexpected responses

Check the actual status, content type and body against the selected operation. Use `result` for a declared negative response. An undeclared status or a malformed body is a different failure: correct the service or the contract rather than casting the response. For gRPC check the method descriptor, endpoint, transport credentials and deadline.

## Drift and isolation

Recreate the same source inputs, migrations and generation options before comparing outputs. Review changed operations, status codes and column types before updating generated files. For SSR, a saved observation is evidence of a particular run; a stale fixture is not proof that a page is still reachable.

If a test passes alone but fails in a suite, inspect shared session values, database isolation and hard-coded ports. Make mutable values test-scoped, or allocate unique keys and dispose of them. Session values are not singletons across worker processes. A borrowed database is never a safe place for destructive cleanup by default; identify what the test owns before deleting anything.

## CI checklist

1. Pin the runtime and install from the lockfile. Build the checkout before invoking the local CLI.
2. Provision only the required tools, such as a browser or a Docker daemon. Use isolated services and test credentials.
3. Run the applicable `generate`, `compose` or `introspect` command with `--check`, using the same inputs as development.
4. Run `tinfra test` with the intended runner. Preserve failure diagnostics even if cleanup also fails.
5. After an interrupted run, identify orphaned resources before using [clean](/docs/reference/cli/#clean-up). Handle remotely owned containers on their own host.
