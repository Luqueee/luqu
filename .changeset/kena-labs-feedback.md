---
'tinfra': minor
'@tinfra/cli': minor
---

- `container()` takes `network: 'host'`, read-only or writable `binds`, anonymous `volumes`, `capAdd`/`capDrop` and `stopTimeout`; removing a container also removes its anonymous volumes. The engine conformance suite checks them, and the Testcontainers engine runs it against real Docker (#196, #199).
- `tinfra test --logs` also writes the run's own output as `test.log`, and `--redact NAME,...` replaces the values of those environment variables with `<NAME>` in every log file (#197).
- `pipe(fn)` composes stack helpers in application order: `tinfra.use(docker()).pipe(withDb).pipe(withApi)` (#201).
- `bind(name, resource, { expect: { used, reason?, timeoutMs? } })` fails the session when a dependency was never used, checked after the tests and before release (#202, #205).
- **Behaviour change:** `keys(pattern, { limit })` throws an error coded `keys_truncated` when more than `limit` keys match instead of silently returning the first ones; `{ partial: true }` keeps the old result (#206).
- `database(n)` shares one connection per database number; each call gets its own handle and the connection closes with the last one (#206, #207).
- Fixes: Puppeteer reports redirect hops Chrome sends without `beforeRequestSent` (#203); a service whose working directory does not exist fails with that path instead of crashing the CLI (#207); the `tinfra` command run from a checkout uses the CLI built beside it.
