import { createServer } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runWebDriverConformance } from '../../../../src/protocols/clients/web/driver/conformance';
import { playwright, puppeteer } from '../../../../src/protocols/clients/web-engines';

let url = '';
const server = createServer((request, response) => {
  if (request.url === '/api/conformance') {
    response.writeHead(200);
    response.end('ok');
    return;
  }
  response.writeHead(200, { 'content-type': 'text/html' });
  const update = request.url === '/?delayed=1';
  response.end(`<!doctype html><p>Ready</p><label>Name <input></label>
    <p data-testid="result">Waiting</p><button onclick="send()">Send request</button>
    <script>async function send() {
      await fetch('/api/conformance');
      ${update ? "setTimeout(() => { document.querySelector('[data-testid=result]').textContent = document.querySelector('input').value; }, 100);" : ''}
    }</script>`);
});

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('server has no TCP address');
  url = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

describe.each([
  ['Playwright', playwright],
  ['Puppeteer', puppeteer],
] as const)('%s fixture conformance', (_name, createDriver) => {
  function check(path: string, timeoutMs: number) {
    const found = runWebDriverConformance(createDriver(), {
      fixture: { url: `${url}${path}` },
      timeoutMs,
    }).find(
      (item) =>
        item.name === 'navigates, resolves semantic locators and observes correlated requests',
    );
    if (!found) throw new Error('fixture check missing');
    return found.run();
  }

  it('accepts a normalized URL and an existing result updated asynchronously', async () => {
    // The browser runs on its own clock, which the test runner's fake timers cannot control.
    await expect(check('?delayed=1', 2000)).resolves.toBeUndefined();
  }, 30_000);

  it('rejects a result that never updates within the timeout', async () => {
    let failure: unknown;
    try {
      await check('?stuck=1', 250);
    } catch (error) {
      failure = error;
    }
    if (!(failure instanceof Error) || !(failure.cause instanceof Error))
      throw new Error('expected a conformance failure with its underlying cause');
    expect(failure.cause.message).toBe('locator action did not update the page');
  }, 30_000);
});
