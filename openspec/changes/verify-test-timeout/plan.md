# Give the verify job the same test timeouts as test:unit

The `verify` job ran plain `bun --bun vitest run`, with vitest's default 5 s per test, while `bun run test:unit` passes `--testTimeout=30000 --hookTimeout=30000`. Tests that do real work (project loads, spawns, analyzer fingerprints) timed out on a loaded runner in the `verify` job of PRs #190, #196 and #197, and on `main` after #196 (run 50274691804): `discover-web` "generates reviewable N1 evidence…", the gin "tracks relevant inputs and rejects unsafe cache inputs", and `generated.test.ts` "generates and checks source-backed bindings" even with its own 15 s.

- [x] Pass `--testTimeout=30000 --hookTimeout=30000` to the vitest step of `verify`, as `test:unit` does.

Only the timeout of a test that is slow, not failing, changes: a hung test still fails, after 30 s instead of 5 s. The `browser` job and the external-analyzer step keep their own commands.

## Open questions

- The Puppeteer redirect test (`correlates redirect responses to their requests`) is a real browser/Puppeteer defect (the redirect hop's `beforeRequestSent` is occasionally never delivered), not a timeout, and is not covered here.
