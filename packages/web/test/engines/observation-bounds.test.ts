import { createServer } from 'node:http';
import { Effect } from 'effect';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolveWebDiscovery } from '@luqu/discovery';
import { chromium } from 'playwright-core';
import { semanticSession } from '../../src/engines/shared/chromium-semantic';
import { semanticFacts } from '../../src/driver';
import { observeWebAdapter, playwright, puppeteer } from '../../src';

const engines = [
  ['Playwright', playwright],
  ['Puppeteer', puppeteer],
] as const;

const boundedPage = (extra: number) =>
  `data:text/html,${encodeURIComponent(
    '<button aria-label="Duplicate"></button>' +
      '<div></div>'.repeat(96 + extra) +
      (extra === 155 ? '<button>Duplicate</button><a href="/late">Late</a>' : ''),
  )}`;

describe.each(engines)('%s bounded observation', (_name, engine) => {
  it('enumerates semantic elements across whitespace text nodes', async () => {
    const browser = await engine().launch({}, { signal: new AbortController().signal });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(
        `data:text/html,${encodeURIComponent('<button>First</button>\n   <button>Second</button>')}`,
      );
      const facts = await page.enumerate({ elements: 10, links: 10 });
      expect(facts.elementsTruncated).toBe(false);
      expect(facts.elements).toContainEqual({ role: 'button', name: 'First' });
      expect(facts.elements).toContainEqual({ role: 'button', name: 'Second' });
    } finally {
      await browser.close();
    }
  }, 30_000);

  it('bounds sparse scans without claiming unique semantic facts', async () => {
    const browser = await engine().launch({}, { signal: new AbortController().signal });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(boundedPage(155));
      const facts = await page.enumerate({ elements: 1, links: 1 });
      expect(facts.elementsTruncated).toBe(true);
      expect(facts.elements).toEqual([]);
      expect(facts.linksTruncated).toBe(true);
      expect(facts.links).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 30_000);

  it('distinguishes an exact scan budget from one node beyond it', async () => {
    const browser = await engine().launch({}, { signal: new AbortController().signal });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(boundedPage(0));
      const exact = await page.enumerate({ elements: 1, links: 1 });
      expect(exact.elementsTruncated).toBe(false);
      expect(exact.elements).toContainEqual({ role: 'button', name: 'Duplicate' });
      expect(exact.linksTruncated).toBe(false);
      await page.goto(boundedPage(1));
      const semanticOverflow = await page.enumerate({ elements: 1, links: 1 });
      expect(semanticOverflow.elementsTruncated).toBe(true);
      expect(semanticOverflow.elements).toEqual([]);
      expect(semanticOverflow.linksTruncated).toBe(false);
      await page.goto(boundedPage(2));
      expect((await page.enumerate({ elements: 1, links: 1 })).linksTruncated).toBe(true);
    } finally {
      await browser.close();
    }
  }, 30_000);
});

describe('observation with a stalled resource', () => {
  let url = '';
  let imageStarted: (() => void) | undefined;
  let imageRequests = 0;
  const server = createServer((request, response) => {
    if (request.url === '/pending-image') {
      imageRequests += 1;
      imageStarted?.();
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<button>Available now</button><img src="/pending-image">');
  });
  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No TCP address');
    url = `http://127.0.0.1:${address.port}/`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });
  describe.each(engines)('%s', (name, engine) => {
    it('handles a stalled image within the observation deadline', async () => {
      const before = imageRequests;
      const result = await resolveWebDiscovery(
        [
          observeWebAdapter(engine(), {
            target: url,
            limits: { timeMs: 5_000 },
            consent: () => true,
          }),
        ],
        { cwd: '.', signal: new AbortController().signal, levelCap: 'N0' },
      );
      expect(imageRequests).toBeGreaterThan(before);
      const codes = result.diagnostics.map(({ code }) => code);
      if (name === 'Playwright') {
        expect(
          result.evidence.some(
            (fact) =>
              fact.kind === 'element' && JSON.stringify(fact.value).includes('Available now'),
          ),
        ).toBe(true);
        expect(codes).toContain('WEB-SEMANTICS-INCOMPLETE');
        expect(codes).not.toContain('WEB-TIME-LIMIT');
      } else {
        expect(result.evidence).toEqual([]);
        expect(codes).toContain('WEB-TIME-LIMIT');
      }
    }, 15_000);
    it('keeps ordinary navigation waiting for the load event', async () => {
      const browser = await engine().launch({}, { signal: new AbortController().signal });
      const controller = new AbortController();
      try {
        const page = await (await browser.newContext()).newPage();
        const requestedImage = new Promise<void>((resolve) => {
          imageStarted = resolve;
        });
        let completed = false;
        const navigation = page.goto(url, { signal: controller.signal }).then(
          () => {
            completed = true;
          },
          () => undefined,
        );
        await requestedImage;
        await page.locate({ by: 'text', text: 'Available now' }).waitFor();
        expect(completed).toBe(false);
        controller.abort();
        await navigation;
      } finally {
        imageStarted = undefined;
        controller.abort();
        await browser.close();
      }
    }, 15_000);
  });
});
it.each(['DOM.describeNode', 'Accessibility.getPartialAXTree'])(
  'restarts after Chromium reports a stale node in %s',
  async (method) => {
    const browser = await chromium.launch({ headless: true, chromiumSandbox: true });
    try {
      const page = await browser.newPage();
      await page.setContent(
        '<button>Unique</button><button>Duplicate</button><button>Duplicate</button>',
      );
      const session = await page.context().newCDPSession(page);
      let injected = false;
      session.send = new Proxy(session.send.bind(session), {
        apply(target, receiver, args: unknown[]) {
          if (!injected && args[0] === method) {
            injected = true;
            return Promise.reject(
              new Error(`Protocol error (${method}): Could not find node with given id`),
            );
          }
          const result: unknown = Reflect.apply(target, receiver, args);
          return result;
        },
      });
      try {
        const result = await Effect.runPromise(
          semanticFacts(semanticSession(session, 20), 20, ({ role, name }) =>
            role === 'button'
              ? page.getByRole('button', { name, exact: true }).count()
              : Promise.resolve(0),
          ),
        );
        expect(injected).toBe(true);
        expect(result.elements).toContainEqual({ role: 'button', name: 'Unique' });
        expect(result.elements).not.toContainEqual({ role: 'button', name: 'Duplicate' });
        expect('ambiguous' in result && result.ambiguous).toBe(true);
      } finally {
        await session.detach();
      }
    } finally {
      await browser.close();
    }
  },
  30_000,
);
