# Isolate external command retries from leftover processes

Retries of network commands (`executeRetrying`) only checked that the parent command had written its exit status. A descendant it left behind (background, `setsid`, daemonized) kept running into the next attempt. Now, after the proof that the parent ended, the runner restarts the container with SIGKILL and zero grace time, which kills every process in it; filesystem and bridge attachment are kept, so no staged data is lost and no other container is touched. If the restart fails or the container is not running afterwards, the error is propagated and never retried. A timeout still has no proof and is never retried (unchanged). Recreating the container was rejected: it would need to re-copy the staged files and Bun for no extra safety, since the cgroup kill already covers all descendants. The restart can interrupt writers mid-write, so locks or partial files may remain and a later attempt may fail or see that state; this is not repaired. No restart follows the last attempt. No product behavior changes; the three attempts for network, security and report/cleanup from PR #167 are preserved.

## Phase 1 — Kill leftovers before retrying

- [x] `executeRetrying` restarts the container (`isolate`) after proof of end and retries only if it succeeded and the container runs.
- [x] Unit tests with a fake `docker`: restart precedes each retry; restart failure or a stopped container runs once.
- [x] Checked once against real Docker (node:24.21.0-bookworm with the createContainer options): background, `setsid` and daemonized descendants of a failed attempt were gone at the start of the next, and a timeout was not retried. Not kept as a test.
