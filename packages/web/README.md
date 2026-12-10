# @luqu/web

The port Luqu uses to drive a browser, with isolated contexts, semantic locators and a redacted log of what the browser sent. Playwright and Puppeteer are supplied as driver values (ADR 0014).

> **Status: experimental.** The API may change before the first release.

## Typed project client

Generate the reviewed web source with `luqu generate` before type-checking tests. Include
`<output>/*/registry.d.ts` in the project's `tsconfig.json` `include` array alongside its source
and test files (`<output>` defaults to `.luqu`); tests do not import generated artifacts. Configure the binding in `luqu.config.ts`:

```ts
import { playwright, webClient } from '@luqu/web';

// `site` is the binding name and the generated model key.
luqu.bind('site', app, {
  source: { kind: 'web', path: 'web.json' },
  clientScope: 'test',
  client: webClient({ driver: playwright(), model: 'site', root: new URL('.', import.meta.url) }),
});
```

The root is the configuration directory, independent of the process working directory. Luqu passes
the effective output root to the client: the CLI `--output` overrides the project's `output`, which
defaults to `.luqu`. Direct sessions use the project setting. Creating the factory does not load
generated files or start a browser, so generation works on a clean checkout. Each test acquires a
disposable client and its own browser contexts. Missing, modified, or stale artifacts fail with an
instruction to regenerate.

```ts
test('greets', { needs: ['site'] }, async ({ site }) => {
  const home = await site.client.open('home');
  await home.fill('name', 'Ada');
  await home.click('greet');
  expect(await home.text('greeting')).toBe('Hello, Ada!');
});
```

Observed page IDs use normalized paths and element IDs use normalized role and accessible name
(for example, `element-button-save`); normalization collisions are diagnosed and omitted. When
an observed locator is included in a generated model, its provenance remains observed and it can
locate an element without per-element acceptance. It is not an assertion or expected outcome;
uniqueness and identity are limited to the observed page state and are not guaranteed later.
Ambiguous role-and-name candidates are omitted with a diagnostic; where the same element has an
independently unique `data-testid`, observation can expose that identifier instead. Test identifiers
are evidence only, and are omitted when uniqueness cannot be established within the page bounds.
Ordinary `luqu test` can reuse intact saved observed artifacts without observing
again. Its warning means the live state and application or service changes were
not verified; matching saved hashes and available static route evidence do not
prove that observed locators still apply.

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

## Observe a running application

`observeWebAdapter` contributes N0 evidence to `resolveWebDiscovery`. The `consent` callback receives the target, limits and risk notice before any browser starts; return `true` only after the user has reviewed them. No observation is authorized by default.

```ts
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { resolveWebDiscovery } from '@luqu/discovery';
import { observeWebAdapter, playwright } from '@luqu/web';

const prompt = createInterface({ input: stdin, output: stdout });
const adapter = observeWebAdapter(playwright(), {
  target: 'http://localhost:3000/',
  consent: async (notice) => {
    console.log(notice);
    return (await prompt.question('Allow observation? Type yes: ')) === 'yes';
  },
});
const result = await resolveWebDiscovery([adapter], {
  cwd: process.cwd(),
  signal: new AbortController().signal,
  levelCap: 'N0',
});
prompt.close();
```

Defaults are 25 pages, depth 2, 30 seconds, 200 elements and 100 links per page; `limits` can override them. Luqu follows only links on the initial origin and does not inspect a destination reached by an external redirect. It never clicks, fills or submits, but page JavaScript and ordinary requests, including POST and third-party requests, run normally and can cause real effects or disclose data. This is not network or host containment. The application is borrowed and never stopped.

Enumeration is deliberately incomplete: it reports a subset of visible native controls and explicit roles with names that can be established conservatively. Nested labels, `aria-labelledby`, other semantics and dynamic content may be missed. URL query parameters, credentials and fragments are omitted from evidence and diagnostics but preserved in navigation; visible names and URL path segments may still contain sensitive data. Results carry observed provenance and coverage diagnostics, not authoritative declarations; review them before editing a contract.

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
