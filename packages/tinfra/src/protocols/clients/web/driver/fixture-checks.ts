import { Effect } from 'effect';
import type { RawWebEvent } from '../observation';
import { attempt, run } from './effect';
import { withBrowser, withContext } from './lifecycle-checks';
import type { WebConformanceCheck } from './lifecycle-checks';
import type { WebContext, WebDriver, WebElement } from './model';

/**
 * URL of a page containing a "Name" labelled input, a "Send request" button,
 * a `result` test id and "Ready" text. Clicking the button sends a GET to
 * `/api/conformance` and changes the result text to the input's value.
 */
export interface WebConformanceFixture {
  readonly url: string;
}

function waitForResult(result: WebElement, timeoutMs: number): Promise<void> {
  return run(
    Effect.gen(function* () {
      yield* attempt(() => result.waitFor({ timeoutMs }));
      while ((yield* attempt(() => result.text({ timeoutMs }))) !== 'Tinfra') {
        yield* Effect.sleep(50);
      }
    }).pipe(
      Effect.timeoutOrElse({
        duration: timeoutMs,
        orElse: () => Effect.fail(new Error('locator action did not update the page')),
      }),
    ),
  );
}

function waitForEvents(
  events: RawWebEvent[],
  failure: () => { error: unknown } | undefined,
  timeoutMs: number,
): Promise<void> {
  return run(
    Effect.gen(function* () {
      while (true) {
        const failed = failure();
        if (failed) yield* Effect.fail(failed.error);
        const request = events.find(
          (event) => event.kind === 'request' && new URL(event.url).pathname === '/api/conformance',
        );
        if (
          request?.kind === 'request' &&
          events.some((event) => event.kind === 'response' && event.id === request.id)
        )
          return;
        yield* Effect.sleep(50);
      }
    }).pipe(
      Effect.timeoutOrElse({
        duration: timeoutMs,
        orElse: () => Effect.fail(new Error('fixture request and response not observed in time')),
      }),
    ),
  );
}

async function exerciseFixture(
  context: WebContext,
  fixture: WebConformanceFixture,
  timeoutMs: number,
): Promise<void> {
  const events: RawWebEvent[] = [];
  let failure: { error: unknown } | undefined;
  const collected = (async () => {
    for await (const event of context.events) events.push(event);
  })().catch((error: unknown) => {
    failure = { error };
  });
  const page = await context.newPage();
  await page.goto(fixture.url);
  if (page.url() !== new URL(fixture.url).href) throw new Error('navigation URL differs');
  await page.locate({ by: 'text', text: 'Ready' }).waitFor();
  await page.locate({ by: 'label', label: 'Name' }).fill('Tinfra');
  await page.locate({ by: 'role', role: 'button', name: 'Send request', exact: true }).click();
  const result = page.locate({ by: 'testId', id: 'result' });
  await waitForResult(result, timeoutMs);
  await waitForEvents(events, () => failure, timeoutMs);
  await context.close();
  await collected;
  if (failure) throw failure.error;
  const request = events.find(
    (event) => event.kind === 'request' && new URL(event.url).pathname === '/api/conformance',
  );
  if (!request || request.kind !== 'request') throw new Error('fixture request not observed');
  if (
    !events.some(
      (event) => event.kind === 'response' && event.id === request.id && event.status === 200,
    )
  )
    throw new Error('fixture response not correlated');
}

/** Exercises only the portable page and context interfaces. */
export function fixtureChecks(
  driver: WebDriver,
  fixture: WebConformanceFixture,
  timeoutMs: number,
): readonly WebConformanceCheck[] {
  const rule = 'navigates, resolves semantic locators and observes correlated requests';
  return [
    {
      name: rule,
      run: () =>
        run(
          withBrowser(driver, (browser) =>
            withContext(browser, (context) =>
              attempt(() => exerciseFixture(context, fixture, timeoutMs)).pipe(
                Effect.mapError((cause) => new Error(rule, { cause })),
              ),
            ),
          ),
        ),
    },
  ];
}
