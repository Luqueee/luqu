import { expect } from 'vitest';
import { vitest } from 'luqu/vitest';
import lq from './luqu.config';

const id = (html: string) => html.match(/data-testid="render-id">([^<]+)<\/p>/)?.[1];

lq.test(vitest)(
  'reuses an observed model for hydrated SSR',
  { needs: ['site'] },
  async ({ site }) => {
    const first = id(await (await fetch(site.url)).text());
    const second = id(await (await fetch(site.url)).text());
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
    const page = await site.client.open('page-root');
    expect(await page.text('element-testid-render-id-5299cf847daf')).toBeTruthy();
    await page.fill('element-textbox-your-name', 'Ada');
    await page.click('element-button-greet');
    expect(await page.text('element-testid-greeting-18f6b0200b6f')).toBe('Hello, Ada!');
  },
);
