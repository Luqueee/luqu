import { expectTypeOf } from 'vitest';
import { launch, playwright, puppeteer } from '../../../../src/clients/web';
import type { WebDriver } from '../../../../src/clients/web';

expectTypeOf(playwright()).toEqualTypeOf<WebDriver>();
expectTypeOf(puppeteer()).toEqualTypeOf<WebDriver>();
const browser = launch(playwright());
type Opened = Awaited<ReturnType<Awaited<typeof browser>['page']>>;
expectTypeOf<Opened['native']>().toBeUnknown();
const puppeteerBrowser = launch(puppeteer());
type PuppeteerOpened = Awaited<ReturnType<Awaited<typeof puppeteerBrowser>['page']>>;
expectTypeOf<PuppeteerOpened['native']>().toBeUnknown();
