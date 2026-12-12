import { expectTypeOf } from 'vitest';
import { webClient } from '../../../../src/clients/web';
import type { WebDriver } from '../../../../src/clients/web';

declare module '../../../../src/clients/web/session/client' {
  interface WebModels {
    site: { readonly home: { readonly elements: { readonly name: {}; readonly greet: {} } } };
  }
}

declare const driver: WebDriver;
const factory = webClient({ driver, model: 'site', root: new URL('.', import.meta.url) });
const client = await factory({ url: 'http://localhost' }, { signal: new AbortController().signal });
const home = await client.open('home');
expectTypeOf(home.text('name')).toEqualTypeOf<Promise<string>>();
await home.fill('name', 'Ada');
await home.click('greet');
// @ts-expect-error unknown page
await client.open('removed');
// @ts-expect-error unknown element
await home.click('removed');
// @ts-expect-error unknown model
webClient({ driver, model: 'other', root: new URL('.', import.meta.url) });
