# @luqu/web

The port Luqu uses to drive a browser, with isolated contexts, semantic locators and a redacted log of what the browser sent. It ships no browser technology: a driver is a value you pass in, and an engine for a particular browser library is a separate step (ADR 0014).

> **Status: experimental.** The API follows [ADR 0014](../../docs/decisions/0014-web-testing.md) and may change before the first engine.

## Use a driver

```ts
import { launch } from '@luqu/web';

await using browser = await launch(driver);
await using page = await browser.page({ baseUrl: app.url });

await page.goto('/users'); // resolved against baseUrl
page.requests.find({ method: 'GET', url: /\/api\/users\// }); // what the browser sent, oldest first
```

`launch` returns a browser that closes with `await using`. Each page has a context of its own, so cookies, storage and events never leak between tests; disposing the page closes its context. Inside a project, build the browser once per worker and a page per test:

```ts
luqu
  .value('browser', () => launch(driver), { scope: 'session' })
  .value('page', ({ app, browser }) => browser.page({ baseUrl: app.url }), {
    scope: 'test',
    needs: ['app', 'browser'],
  });
```

## Locators

Elements are found by role and accessible name, label, test identifier or text, in that order of preference. A CSS or positional selector string does not compile.

```ts
page.locate({ by: 'role', role: 'button', name: 'New user' });
```

## Observed requests

Every request, response, failure and page error is recorded as an event with a sequence number and the label `evidence: 'observed'`. The values of `authorization`, `cookie`, `set-cookie` and `proxy-authorization` are replaced by `[redacted]`, bodies are not kept unless `observe.bodies` sets a limit, and the log keeps `observe.capacity` events (1000 by default), counting the ones it discards in `dropped`.

## Write a driver

Implement `WebDriver` and run the conformance suite from your test runner:

```ts
import { runWebDriverConformance } from '@luqu/web';

for (const check of runWebDriverConformance(driver, { exercise, openResources })) {
  it(check.name, () => check.run());
}
```

The suite checks that `close` is idempotent, that closing a context ends its events, and that a launch rejects once its signal aborts. `exercise` (make a page send one request) switches on the check that events stay in their context, and `openResources` (how many browsers or contexts are still open) the check that an aborted launch leaves nothing behind. Checks that need a real page join the suite with the first engine.

Importing the package loads no browser library and starts no process.
