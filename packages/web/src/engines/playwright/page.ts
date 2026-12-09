import { Effect } from 'effect';
import type { Locator as PlaywrightLocator, Page } from 'playwright-core';
import { attempt, pageEnumeration, run } from '../../driver';
import type { Locator, WebElement, WebPage, WebPageFacts } from '../../driver';
import { execute } from '../lifecycle';

const roles: readonly Parameters<Page['getByRole']>[0][] = [
  'alert',
  'alertdialog',
  'application',
  'article',
  'banner',
  'blockquote',
  'button',
  'caption',
  'cell',
  'checkbox',
  'code',
  'columnheader',
  'combobox',
  'complementary',
  'contentinfo',
  'definition',
  'deletion',
  'dialog',
  'directory',
  'document',
  'emphasis',
  'feed',
  'figure',
  'form',
  'generic',
  'grid',
  'gridcell',
  'group',
  'heading',
  'img',
  'insertion',
  'link',
  'list',
  'listbox',
  'listitem',
  'log',
  'main',
  'marquee',
  'math',
  'meter',
  'menu',
  'menubar',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'navigation',
  'none',
  'note',
  'option',
  'paragraph',
  'presentation',
  'progressbar',
  'radio',
  'radiogroup',
  'region',
  'row',
  'rowgroup',
  'rowheader',
  'scrollbar',
  'search',
  'searchbox',
  'separator',
  'slider',
  'spinbutton',
  'status',
  'strong',
  'subscript',
  'superscript',
  'switch',
  'tab',
  'table',
  'tablist',
  'tabpanel',
  'term',
  'textbox',
  'time',
  'timer',
  'toolbar',
  'tooltip',
  'tree',
  'treegrid',
  'treeitem',
];
const options = (timeoutMs?: number) => (timeoutMs === undefined ? {} : { timeout: timeoutMs });

function element(page: Page, locator: Locator): WebElement {
  let target: PlaywrightLocator;
  switch (locator.by) {
    case 'role': {
      const role = roles.find((candidate) => candidate === locator.role);
      if (!role) throw new Error(`Unsupported accessible role: ${locator.role}`);
      target = page.getByRole(role, {
        ...(locator.name === undefined ? {} : { name: locator.name }),
        ...(locator.exact === undefined ? {} : { exact: locator.exact }),
      });
      break;
    }
    case 'label':
      target = page.getByLabel(locator.label);
      break;
    case 'testId':
      target = page.getByTestId(locator.id);
      break;
    case 'text':
      target = page.getByText(locator.text);
      break;
  }
  return {
    click: (o) => run(attempt(() => target.click(options(o?.timeoutMs)))),
    fill: (value, o) => run(attempt(() => target.fill(value, options(o?.timeoutMs)))),
    text: (o) => run(attempt(() => target.innerText(options(o?.timeoutMs)))),
    waitFor: (o) =>
      run(attempt(() => target.waitFor({ state: 'attached', ...options(o?.timeoutMs) }))),
  };
}

export function wrapPage(page: Page): WebPage<Page> {
  return {
    native: page,
    goto: (url, navigation) =>
      execute(
        attempt(() => page.goto(url)).pipe(
          Effect.asVoid,
          Effect.onInterrupt(() => Effect.ignore(attempt(() => page.close()))),
        ),
        navigation?.signal,
      ),
    locate: (locator) => element(page, locator),
    enumerate: (limits, enumeration) =>
      execute(
        attempt(() => page.evaluate<WebPageFacts>(pageEnumeration(limits))).pipe(
          Effect.onInterrupt(() => Effect.ignore(attempt(() => page.close()))),
        ),
        enumeration?.signal,
      ),
    url: () => page.url(),
  };
}
