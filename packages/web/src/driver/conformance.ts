import { isolationCheck } from './isolation-check';
import { leakCheck, lifecycleChecks } from './lifecycle-checks';
import { fixtureChecks } from './fixture-checks';
import type { WebConformanceFixture } from './fixture-checks';
import type { WebConformanceCheck } from './lifecycle-checks';
import type { WebDriver, WebPage } from './model';

export type { WebConformanceCheck } from './lifecycle-checks';
export type { WebConformanceFixture } from './fixture-checks';

/** Optional inputs that switch on the checks that need them; without one the check is not listed. */
export interface WebConformanceOptions {
  /** Makes the page perform one request the driver reports, for example by navigating to a fixture. */
  readonly exercise?: (page: WebPage) => Promise<void>;
  /** Enables real-page navigation, semantic locator and observation checks. */
  readonly fixture?: WebConformanceFixture;
  /** How many browsers, contexts or processes the driver still holds open. */
  readonly openResources?: () => number | Promise<number>;
  /** How long the checks wait for events to end; defaults to 5000. */
  readonly timeoutMs?: number;
}

/**
 * The checks every {@link WebDriver} must pass: idempotent close, events that end with their
 * context, launches that reject once aborted, and, when the options allow it, events that stay in
 * their context and nothing left open after an aborted launch.
 *
 * @param driver - The driver under test.
 * @param options - What switches on the checks that need a page or a resource count.
 * @returns Checks to run one by one from your test runner; each rejects naming the rule it broke.
 * @remarks The fixture enables real-page checks; it is optional for browser-free drivers.
 * @example
 * ```ts
 * for (const check of runWebDriverConformance(driver)) it(check.name, () => check.run());
 * ```
 */
export function runWebDriverConformance(
  driver: WebDriver,
  options: WebConformanceOptions = {},
): readonly WebConformanceCheck[] {
  const { exercise, fixture, openResources, timeoutMs = 5000 } = options;
  return [
    ...lifecycleChecks(driver, timeoutMs),
    ...(exercise
      ? [isolationCheck(driver, exercise, timeoutMs)]
      : fixture
        ? [
            isolationCheck(
              driver,
              async (page) => {
                await page.goto(fixture.url);
                await page.locate({ by: 'role', role: 'button', name: 'Send request' }).click();
                await page.locate({ by: 'testId', id: 'result' }).waitFor();
              },
              timeoutMs,
            ),
          ]
        : []),
    ...(openResources ? [leakCheck(driver, openResources)] : []),
    ...(fixture ? fixtureChecks(driver, fixture, timeoutMs) : []),
  ];
}
