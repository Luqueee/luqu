import { expectTypeOf } from 'vitest';
import { launch } from '../../../../../src/protocols/clients/web';
import type { Locator, WebDriver, WebPage } from '../../../../../src/protocols/clients/web';

declare const page: WebPage;
page.locate({ by: 'role', role: 'button', name: 'New user' });
page.locate({ by: 'label', label: 'Search' });
// @ts-expect-error -- a raw CSS selector is not a locator
page.locate('button.primary');
// @ts-expect-error -- a role locator needs the role
page.locate({ by: 'role' });
// @ts-expect-error -- positional selectors are not part of the port
page.locate({ by: 'css', selector: 'li:nth-child(2)' });
expectTypeOf<Locator['by']>().toEqualTypeOf<'role' | 'label' | 'testId' | 'text'>();

declare const driver: WebDriver<{ readonly vendorPage: true }>;
expectTypeOf(launch(driver)).resolves.toHaveProperty('page');
declare const opened: Awaited<ReturnType<typeof launch<{ readonly vendorPage: true }>>>;
expectTypeOf<Awaited<ReturnType<typeof opened.page>>['native']>().toEqualTypeOf<{
  readonly vendorPage: true;
}>();
