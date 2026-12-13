import { Effect } from 'effect';
import type { RawWebEvent } from '../observation';
import { attempt, run } from './effect';
import { withBrowser, withContext } from './lifecycle-checks';
import type { WebConformanceCheck } from './lifecycle-checks';
import type { WebContext, WebDriver, WebPage } from './model';

async function collect(context: WebContext): Promise<readonly RawWebEvent[]> {
  const seen: RawWebEvent[] = [];
  for await (const event of context.events) seen.push(event);
  return seen;
}

/** Only the context whose page made a request may observe it. */
export function isolationCheck(
  driver: WebDriver,
  exercise: (page: WebPage) => Promise<void>,
  timeoutMs: number,
): WebConformanceCheck {
  return {
    name: 'keeps the events of one context out of another',
    run: () =>
      run(
        withBrowser(driver, (browser) =>
          withContext(browser, (active) =>
            withContext(browser, (idle) =>
              Effect.gen(function* () {
                const activeSeen = collect(active);
                const idleSeen = collect(idle);
                const page = yield* attempt(() => active.newPage());
                yield* attempt(() => exercise(page));
                yield* attempt(() => active.close());
                yield* attempt(() => idle.close());
                const [mine, theirs] = yield* attempt(() =>
                  Promise.all([activeSeen, idleSeen]),
                ).pipe(
                  Effect.timeoutOrElse({
                    duration: timeoutMs,
                    orElse: () => Effect.fail(new Error('closing a context must end its events')),
                  }),
                );
                if (!mine.some((event) => event.kind === 'request'))
                  return yield* Effect.fail(
                    new Error('the context that made a request must observe it'),
                  );
                if (theirs.some((event) => event.kind === 'request'))
                  return yield* Effect.fail(
                    new Error('a request must not be observed by another context'),
                  );
                return undefined;
              }),
            ),
          ),
        ),
      ),
  };
}
