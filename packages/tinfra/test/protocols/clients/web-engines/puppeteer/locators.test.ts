import * as Puppeteer from 'puppeteer-core';
import { describe, expect, it } from 'vitest';
import { wrapPage } from '../../../../../src/protocols/clients/web-engines/puppeteer/page';

const launchOptions = {
  protocol: 'webDriverBiDi',
  ...(process.env.PUPPETEER_EXECUTABLE_PATH
    ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH }
    : { channel: 'chrome' as const }),
} as const;

describe('Puppeteer locators', () => {
  it('uses the native exact role and name selector for execution', async () => {
    const browser = await Puppeteer.launch(launchOptions);
    try {
      const native = await browser.newPage();
      await native.setContent(
        '<button aria-label="  Big   Name  ">Spaced</button><button>Big Name</button>',
      );
      const page = wrapPage(native);
      const observed = await page.enumerate({ elements: 20, links: 10 });
      expect(observed.elements).toContainEqual({ role: 'button', name: ' Big Name ' });
      expect(observed.elements).toContainEqual({ role: 'button', name: 'Big Name' });
      expect(
        await page.locate({ by: 'role', role: 'button', name: ' Big Name ', exact: true }).text(),
      ).toBe('Spaced');
      expect(
        await page.locate({ by: 'role', role: 'button', name: 'Big Name', exact: true }).text(),
      ).toBe('Big Name');
    } finally {
      await browser.close();
    }
  }, 30_000);

  it('finds implicit images and locators in large documents and shadow roots', async () => {
    const browser = await Puppeteer.launch(launchOptions);
    try {
      const native = await browser.newPage();
      await native.setContent('<img alt="Landscape"><main></main><div id="shadow"></div>');
      await native.evaluate(() => {
        const main = document.querySelector('main');
        if (!main) throw new Error('Missing fixture');
        for (let i = 0; i < 3000; i++) {
          const node = document.createElement('span');
          node.textContent = `Unrelated ${i}`;
          node.dataset.testid = `unrelated-${i}`;
          main.append(node);
        }
        const host = document.querySelector('#shadow');
        if (!host) throw new Error('Missing shadow host');
        host.attachShadow({ mode: 'open' }).innerHTML =
          '<label for="input">Account name</label><input id="input"><button data-testid="submit">Send form</button>';
      });
      const page = wrapPage(native);
      await page.locate({ by: 'role', role: 'img', name: 'Landscape', exact: true }).waitFor();
      await page.locate({ by: 'text', text: 'Send form' }).waitFor();
      await page.locate({ by: 'testId', id: 'submit' }).waitFor();
      await page.locate({ by: 'label', label: 'Account name' }).fill('Ada');
      expect(
        await native.evaluate(
          () => document.querySelector('#shadow')?.shadowRoot?.querySelector('input')?.value,
        ),
      ).toBe('Ada');
      await native.evaluate(() => {
        const frame = document.createElement('iframe');
        frame.srcdoc = '<p data-testid="framed">Frame content</p>';
        document.body.append(frame);
      });
      await page.locate({ by: 'testId', id: 'framed' }).waitFor();
      await page.locate({ by: 'text', text: 'Frame content' }).waitFor();
      await native.evaluate(() => {
        const shadow = document.querySelector('#shadow')?.shadowRoot;
        if (!shadow) throw new Error('Missing shadow root');
        const button = document.createElement('button');
        button.dataset.testid = 'submit';
        button.textContent = 'Send form';
        shadow.append(button);
      });
      await expect(page.locate({ by: 'testId', id: 'submit' }).waitFor()).rejects.toThrow(
        'multiple elements',
      );
      await expect(page.locate({ by: 'text', text: 'Send form' }).waitFor()).rejects.toThrow(
        'multiple elements',
      );
      await native.evaluate(() => {
        const shadow = document.querySelector('#shadow')?.shadowRoot;
        if (!shadow) throw new Error('Missing shadow root');
        const label = document.createElement('label');
        label.textContent = 'Account name';
        label.append(document.createElement('input'));
        shadow.append(label);
      });
      await expect(page.locate({ by: 'label', label: 'Account name' }).waitFor()).rejects.toThrow(
        'multiple elements',
      );
    } finally {
      await browser.close();
    }
  }, 30_000);
});

describe('Puppeteer locators', () => {
  it('does not perform an action after its deadline during a scan', async () => {
    const browser = await Puppeteer.launch(launchOptions);
    try {
      const native = await browser.newPage();
      await native.setContent(
        '<button data-testid="target" onclick="this.textContent = \'clicked\'">target</button>',
      );
      await native.evaluate(() => {
        const button = document.querySelector('button');
        if (!button) throw new Error('Missing button');
        const original = button.getAttribute.bind(button);
        button.getAttribute = (name) => {
          const until = performance.now() + 100;
          while (performance.now() < until) {
            /* simulate a slow page scan */
          }
          return original(name);
        };
      });
      await expect(
        wrapPage(native).locate({ by: 'testId', id: 'target' }).click({ timeoutMs: 10 }),
      ).rejects.toThrow(/timed out/i);
      expect(await native.$eval('button', (button) => button.textContent)).toBe('target');
    } finally {
      await browser.close();
    }
  }, 30_000);
});
