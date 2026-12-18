# Report redirect hops the Puppeteer engine used to lose

`correlates redirect responses to their requests` (Puppeteer) fails intermittently in the `browser` job (runs 50285000176 for PR #200 and 50257488804 for PR #193): `Observed events when waiting for /api/redirect, /api/redirected`. A longer wait cannot help, because the second request is never reported.

## Cause

Puppeteer 26.0.0 over WebDriver BiDi creates a redirect hop only from `network.beforeRequestSent` with `redirectCount` + 1 (`bidi/core/Request.js`); it ignores the hop's `responseStarted` and `responseCompleted`. Under load Chrome (through the bundled chromium-bidi mapper, which pairs CDP `requestWillBeSent` with `requestWillBeSentExtraInfo`; see Chromium issue 40279701) sometimes sends the hop's response events and never its `beforeRequestSent`. Raw events seen in a standalone loop of 8 concurrent browsers (34 of 1200 iterations failed, 33 with the hop's `beforeRequestSent` missing):

```
beforeRequestSent /api/redirect rc0 · responseStarted /api/redirect rc0 302 · responseCompleted /api/redirect rc0 302
responseStarted /api/redirected rc1 200 · responseCompleted /api/redirected rc1 200   (no beforeRequestSent rc1)
```

In a second variant the redirect response itself is reported as `200` while keeping `statusText: "Found"` and its `Location` header (the next hop's `extraInfo.statusCode` replaces the redirect's), which the first fix alone left failing (4 of 480).

## Phases

- [x] Rebuild a hop from its `responseStarted`/`responseCompleted` BiDi events (read from the browser's BiDi connection) when Puppeteer never reported its request; the public event shape is unchanged.
- [x] Restore a redirect status Chrome replaced by the next hop's 2xx, only when the response also carries `Location` and a redirect reason phrase.
- [x] Unit tests feed the engine the missing-`beforeRequestSent` sequence, and the no-duplicate and status cases.
- [x] Move `puppeteer-locators.test.ts` to `puppeteer/locators.test.ts` to stay within the directory entry limit.

## Limits

- The hop is rebuilt from the response side: a hop that fails (`fetchError`) without its request event is still not reported.
- The status restore needs the HTTP/1.x reason phrase; an HTTP/2 redirect (no phrase) keeps the status Chrome reports.
- The real fix is upstream (chromium-bidi/Chrome); drop this once Puppeteer reports every hop.
