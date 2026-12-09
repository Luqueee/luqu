import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveWebDiscovery } from '@luqu/discovery';
import { observeWebAdapter, playwright, puppeteer } from '../../src';

let appUrl = '';
let externalUrl = '';
let postCount = 0;
let externalCount = 0;
let slowStarted: (() => void) | undefined;
const requested: string[] = [];
let clicks = 0;
const external = createServer((_request, response) => {
  externalCount += 1;
  response.end('external');
});
const app = createServer((request, response) => {
  if (request.url) requested.push(request.url);
  if (request.url === '/post') {
    postCount += 1;
    response.end('ok');
    return;
  }
  if (request.url === '/slow') {
    slowStarted?.();
    return;
  }
  if (request.url === '/click') {
    clicks += 1;
    response.end('ok');
    return;
  }
  if (request.url === '/set-cookie') {
    response.setHeader('set-cookie', 'private=one; Path=/');
    response.end('ok');
    return;
  }
  if (request.url === '/cookie-check') {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(
      `<script>document.write('<div role="button" aria-label="' + (document.cookie ? 'shared' : 'isolated') + '"></div>')</script>`,
    );
    return;
  }
  if (request.url === '/redirect') {
    response.writeHead(302, { location: externalUrl });
    response.end();
    return;
  }
  response.writeHead(200, { 'content-type': 'text/html' });
  response.end(`<!doctype html><div role="button" aria-label="Known" onclick="fetch('/click')"></div>
    <div role="button" aria-label="Second"></div>
    <form aria-label="Profile"><label for="user">User</label><input id="user"><label for="choice">Choice</label><select id="choice"><option>One</option></select><button onclick="fetch('/click')">Save</button></form>
    <input type="password" aria-label="Password"><button aria-labelledby="named">Ambiguous</button>
    <div role="button" aria-label="Not the name" aria-labelledby="named"></div><span id="named">Actual</span>
    <div role="unknown" aria-label="Unknown"></div><div hidden role="button" aria-label="Hidden"></div>
    <a href="/next?secret=link-secret#fragment-secret">Next</a><a href="/redirect">Redirect</a><a href="${externalUrl}">Outside</a>
    <script>fetch('/post', { method: 'POST' });</script><img src="${externalUrl}">`);
});
async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No TCP address');
  return `http://127.0.0.1:${address.port}/`;
}
beforeAll(async () => {
  externalUrl = await listen(external);
  appUrl = await listen(app);
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    app.close((error) => (error ? reject(error) : resolve())),
  );
  await new Promise<void>((resolve, reject) =>
    external.close((error) => (error ? reject(error) : resolve())),
  );
});

const engines = [
  ['Playwright', playwright],
  ['Puppeteer', puppeteer],
] as const;
describe.each(engines)('%s observation', (_name, engine) => {
  it('observes conservative facts and natural POST and external traffic without interaction', async () => {
    const beforePost = postCount;
    const beforeExternal = externalCount;
    const result = await resolveWebDiscovery(
      [
        observeWebAdapter(engine(), {
          target: `${appUrl}?token=target-secret#target-fragment`,
          consent: () => true,
        }),
      ],
      { cwd: '.', signal: new AbortController().signal, levelCap: 'N0' },
    );
    const values = result.evidence
      .filter((fact) => fact.kind === 'element')
      .map((fact) => fact.value);
    expect(values).toContainEqual({ role: 'button', name: 'Known' });
    expect(values).toContainEqual({ role: 'form', name: 'Profile' });
    expect(values).toContainEqual({ role: 'textbox', name: 'User' });
    expect(values).toContainEqual({ role: 'combobox', name: 'Choice' });
    expect(values).toContainEqual({ role: 'button', name: 'Save' });
    expect(values).toContainEqual({ role: 'link', name: 'Next' });
    expect(values).not.toContainEqual({ role: 'textbox', name: 'Password' });
    expect(values).not.toContainEqual({ role: 'button', name: 'Ambiguous' });
    expect(values).not.toContainEqual({ role: 'button', name: 'Not the name' });
    expect(values).not.toContainEqual({ role: 'button', name: 'Hidden' });
    expect(postCount).toBeGreaterThan(beforePost);
    expect(externalCount).toBeGreaterThan(beforeExternal);
    expect(clicks).toBe(0);
    expect(result.diagnostics.map((item) => item.code)).toContain('WEB-EXTERNAL-REDIRECT');
    expect(result.evidence.every((fact) => fact.provenance.kind === 'observed')).toBe(true);
    expect(result.evidence.every((fact) => fact.provenance.source.startsWith(appUrl))).toBe(true);
    expect(requested).toContain('/?token=target-secret');
    expect(JSON.stringify(result)).not.toContain('target-secret');
    expect(JSON.stringify(result)).not.toContain('target-fragment');
    expect(requested).toContain('/next?secret=link-secret');
    expect(JSON.stringify(result)).not.toContain('link-secret');
    expect(JSON.stringify(result)).not.toContain('fragment-secret');
    expect(app.listening).toBe(true);
  }, 30_000);
  it('reports page, link and depth limits rather than complete coverage', async () => {
    const result = await resolveWebDiscovery(
      [
        observeWebAdapter(engine(), {
          target: appUrl,
          limits: { pages: 1, links: 1, depth: 0 },
          consent: () => true,
        }),
      ],
      { cwd: '.', signal: new AbortController().signal, levelCap: 'N0' },
    );
    const codes = result.diagnostics.map((item) => item.code);
    expect(codes).toContain('WEB-LINK-LIMIT');
    expect(codes).toContain('WEB-DEPTH-LIMIT');
    expect(codes).toContain('WEB-SEMANTICS-INCOMPLETE');
  }, 30_000);
});

describe.each(engines)('%s observation limits and isolation', (_name, engine) => {
  it('reports page and element truncation', async () => {
    const result = await resolveWebDiscovery(
      [
        observeWebAdapter(engine(), {
          target: appUrl,
          limits: { pages: 1, elements: 1 },
          consent: () => true,
        }),
      ],
      { cwd: '.', signal: new AbortController().signal, levelCap: 'N0' },
    );
    const codes = result.diagnostics.map((item) => item.code);
    expect(codes).toContain('WEB-PAGE-LIMIT');
    expect(codes).toContain('WEB-ELEMENT-LIMIT');
  }, 30_000);

  it('isolates context cookies', async () => {
    const browser = await engine().launch({}, { signal: new AbortController().signal });
    try {
      const first = await browser.newContext();
      const second = await browser.newContext();
      await (await first.newPage()).goto(`${appUrl}set-cookie`);
      const page = await second.newPage();
      await page.goto(`${appUrl}cookie-check`);
      expect((await page.enumerate({ elements: 10, links: 10 })).elements).toContainEqual({
        role: 'button',
        name: 'isolated',
      });
    } finally {
      await browser.close();
    }
  }, 30_000);

  it('cancels a pending navigation without stopping the borrowed server', async () => {
    const pending = new Promise<void>((resolve) => {
      slowStarted = resolve;
    });
    const controller = new AbortController();
    const result = resolveWebDiscovery(
      [observeWebAdapter(engine(), { target: `${appUrl}slow`, consent: () => true })],
      { cwd: '.', signal: controller.signal, levelCap: 'N0' },
    );
    await pending;
    controller.abort(new Error('cancelled'));
    await expect(result).rejects.toBeDefined();
    slowStarted = undefined;
    expect(app.listening).toBe(true);
  }, 30_000);
});
