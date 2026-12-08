# @luqu/web

The port Luqu uses to drive a browser, with isolated contexts, semantic locators and a redacted log of what the browser sent. Playwright and Puppeteer are supplied as driver values (ADR 0014).

> **Status: experimental.** The API may change before the first release.

## Use a driver

Install the optional peer and the browser explicitly:

```sh
npm install playwright-core@1.58.2
npx playwright-core install chromium
```

The driver does not download browsers. CI verifies Chromium; Firefox and WebKit require their own explicit Playwright browser installation and are not verified here. Aborting navigation closes the native page.

Alternatively, install Puppeteer and supply the path to an explicitly installed Chromium executable:

```sh
npm install puppeteer-core@26.0.0
export PUPPETEER_EXECUTABLE_PATH=/path/to/chromium
```

Use `puppeteer()` instead of `playwright()`. Puppeteer supports Chromium only; Firefox and WebKit requests are rejected. Both drivers expose `page.native` as `unknown`, so a consumer can narrow it before using the underlying library.

```ts
import { launch, playwright } from '@luqu/web';

await using browser = await launch(playwright());
await using page = await browser.page({ baseUrl: app.url });

await page.goto('/users'); // resolved against baseUrl
page.requests.find({ method: 'GET', url: /\/api\/users\// }); // recorded browser observations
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

Accessible names and locator matching can differ between engines and browsers. Puppeteer observes page traffic through BiDi; worker traffic and errors emitted immediately by a popup may be missed.

## Observed requests

Requests, responses, failures and page errors observed by the browser are recorded with sequence numbers and the label `evidence: 'observed'`. The values of `authorization`, `cookie`, `set-cookie` and `proxy-authorization` are redacted; the log keeps `observe.capacity` events (1000 by default), counting the ones it discards in `dropped`. Server-side requests, including SSR, are not browser observations.
The driver's raw event stream precedes redaction and can queue events until consumed; its queue is not bounded by the request-log capacity.

If Playwright closes a context before complete request or response headers are available, the event has `headersComplete: false`. Its available headers are redacted normally, but missing names, including sensitive ones, do not prove that the browser omitted them. Independent requests may be recorded in a different order; each request precedes its own response or failure.

Body capture is a driver capability, not a guarantee of the port. Neither built-in driver supports bounded request or response body capture. Requesting `observe.bodies` fails explicitly instead of returning an empty body or reading an unbounded response.

## Write a driver

Implement `WebDriver` and run the conformance suite from your test runner:

```ts
import { runWebDriverConformance } from '@luqu/web';

for (const check of runWebDriverConformance(driver, { exercise, openResources })) {
  it(check.name, () => check.run());
}
```

The suite checks idempotent close, context isolation, event termination and cancellation. Supply the optional fixture to include real-page navigation, locators and observation checks; `exercise` enables event isolation, and `openResources` enables the resource-leak check.

Importing the package loads no browser library and starts no process.
