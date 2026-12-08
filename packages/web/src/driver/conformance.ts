import { isolationCheck } from './isolation-check';
import { leakCheck, lifecycleChecks } from './lifecycle-checks';
import type { WebConformanceCheck } from './lifecycle-checks';
import type { WebDriver, WebPage } from './model';

export type { WebConformanceCheck } from './lifecycle-checks';

/** Optional inputs that switch on the checks that need them; without one the check is not listed. */
export interface WebConformanceOptions {
  /** Makes the page perform one request the driver reports, for example by navigating to a fixture. */
  readonly exercise?: (page: WebPage) => Promise<void>;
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
 * @remarks Checks that need a real page (navigation, locators, observed requests) join this suite
 * with the first engine.
 * @example
 * ```ts
 * for (const check of runWebDriverConformance(driver)) it(check.name, () => check.run());
 * ```
 */
export function runWebDriverConformance(
  driver: WebDriver,
  options: WebConformanceOptions = {},
): readonly WebConformanceCheck[] {
  const { exercise, openResources, timeoutMs = 5000 } = options;
  return [
    ...lifecycleChecks(driver, timeoutMs),
    ...(exercise ? [isolationCheck(driver, exercise, timeoutMs)] : []),
    ...(openResources ? [leakCheck(driver, openResources)] : []),
  ];
}
