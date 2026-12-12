import { describe, expect, it } from 'vitest';
import { launch } from '../../../../../src/protocols/clients/web';
import { memoryDriver } from '../driver/memory';

const base = 'http://app.test:3000';

describe('launch', () => {
  it('resolves relative navigation against the base URL', async () => {
    const memory = memoryDriver();
    await using browser = await launch(memory.driver);
    await using page = await browser.page({ baseUrl: base });
    await page.goto('/users');
    await page.goto('https://other.test/x');
    expect(page.native.visited).toEqual([`${base}/users`, 'https://other.test/x']);
  });

  it('records what the page sends, in its own log', async () => {
    const memory = memoryDriver();
    await using browser = await launch(memory.driver);
    await using first = await browser.page({ baseUrl: base });
    await using second = await browser.page({ baseUrl: base });
    await first.goto('/a');
    await first.close();
    expect(first.requests.find().map(({ url }) => url)).toEqual([`${base}/a`]);
    expect(second.requests.find()).toEqual([]);
  });

  it('closes a page, its context and the browser when the scope ends, even on failure', async () => {
    const memory = memoryDriver();
    await expect(async () => {
      await using browser = await launch(memory.driver);
      await using page = await browser.page({ baseUrl: base });
      await page.goto('/users');
      throw new Error('test failed');
    }).rejects.toThrow('test failed');
    expect(memory.open()).toBe(0);
    expect(memory.closedContexts()).toBe(1);
  });

  it('closes a page twice without failing', async () => {
    const memory = memoryDriver();
    await using browser = await launch(memory.driver);
    const page = await browser.page({ baseUrl: base });
    await page.close();
    await page.close();
    expect(memory.closedContexts()).toBe(1);
  });

  it('closes the context when the page cannot be opened', async () => {
    const memory = memoryDriver({ newPageFails: true });
    await using browser = await launch(memory.driver);
    await expect(browser.page({ baseUrl: base })).rejects.toThrow('newPage failed');
    expect(memory.closedContexts()).toBe(1);
  });
});

describe('body capture and launch failures', () => {
  it('rejects unsupported body capture before opening a context', async () => {
    const memory = memoryDriver();
    await using browser = await launch(memory.driver);
    expect(browser.bodyCapabilities).toEqual({ request: false, response: false });
    await expect(
      browser.page({ baseUrl: base, observe: { bodies: { maxBytes: 32 } } }),
    ).rejects.toThrow('Body capture unavailable: request, response');
    expect(memory.open()).toBe(1);
    await using page = await browser.page({ baseUrl: base });
    expect(page.bodyCapabilities).toEqual(browser.bodyCapabilities);
  });
  it('passes the requested bound to the driver and leaves capture off by default', async () => {
    const memory = memoryDriver();
    const limits: (number | undefined)[] = [];
    const driver = {
      ...memory.driver,
      bodyCapabilities: { request: true, response: true },
      async launch(
        options: Parameters<typeof memory.driver.launch>[0],
        context: Parameters<typeof memory.driver.launch>[1],
      ) {
        const browser = await memory.driver.launch(options, context);
        return {
          ...browser,
          bodyCapabilities: { request: true, response: true },
          async newContext(settings?: { readonly bodies?: { readonly maxBytes: number } }) {
            limits.push(settings?.bodies?.maxBytes);
            const opened = await browser.newContext();
            return {
              ...opened,
              events: {
                async *[Symbol.asyncIterator]() {
                  for await (const event of opened.events) {
                    if (event.kind === 'request' && settings?.bodies) {
                      const bytes = new TextEncoder()
                        .encode('abc')
                        .subarray(0, settings.bodies.maxBytes);
                      yield { ...event, body: bytes };
                    } else {
                      yield event;
                    }
                  }
                },
              },
            };
          },
        };
      },
    };
    await using browser = await launch(driver);
    await using enabled = await browser.page({
      baseUrl: base,
      observe: { bodies: { maxBytes: 3 } },
    });
    await using disabled = await browser.page({ baseUrl: base });
    await enabled.goto('/enabled');
    await disabled.goto('/disabled');
    await enabled.close();
    expect(limits).toEqual([3, undefined]);
    await disabled.close();
    expect(enabled.requests.find()[0]?.body?.bytes).toEqual(new TextEncoder().encode('abc'));
    expect(disabled.requests.find()[0]?.body).toBeUndefined();
  });

  it('rejects a base URL that is not absolute, before opening anything', async () => {
    const memory = memoryDriver();
    await using browser = await launch(memory.driver);
    await expect(browser.page({ baseUrl: '/users' })).rejects.toThrow(TypeError);
    expect(memory.open()).toBe(1);
  });

  it('closes a browser that finished launching after its signal aborted', async () => {
    const memory = memoryDriver({ ignoreAbort: true });
    const controller = new AbortController();
    const launching = launch(memory.driver, { signal: controller.signal });
    controller.abort(new Error('cancelled'));
    await expect(launching).rejects.toThrow('cancelled');
    expect(memory.open()).toBe(0);
  });

  it('rejects at once when the signal is already aborted', async () => {
    const memory = memoryDriver();
    await expect(launch(memory.driver, { signal: AbortSignal.abort() })).rejects.toThrow();
    expect(memory.open()).toBe(0);
  });
});
