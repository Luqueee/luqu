# Never retry an external command whose outcome is unknown

`spawnSync` kills the `docker exec` client when its timeout expires, but not the process the daemon started in the container. Real Docker showed that `executeRetrying` then started a second and third copy while the first was still running. Retry only with proof that the previous attempt ended: the command runs under a wrapper that writes its exit status to a unique file in the container, and after a failure the runner reads it. The client's exit code is not proof (a transport error can exit with a status and leave the process running). Without the file, the error is propagated and the existing container removal (`docker rm -f`) kills every remaining process. Timeouts are unchanged. No product behavior changes.

## Phase 1 — Stop overlapping retries

- [x] Wrap retried commands so they record their exit status, and make `executeRetrying` retry only when that record exists.
- [x] Unit tests with a fake `docker` on `PATH`: timeout and status-without-proof run once; a recorded status allows the retries.
- [x] Check against real Docker with a timeout and a success case.
