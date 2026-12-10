import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import type { WebEvidence } from '@luqu/discovery';
import { observedPages } from '../../../src/project/web/observed-model';

const source = 'http://example.test/';
const page = `${source}#page-0`;
const provenance = { kind: 'observed', source } as const;
function evidence(locators: { role: string; name: string }[]): WebEvidence[] {
  return [
    { kind: 'page', subject: page, value: true, provenance },
    ...locators.map((value, index) => ({
      kind: 'element' as const,
      subject: `${page}-element-${index}`,
      value,
      provenance,
    })),
  ];
}

it('shortens long names and deterministically disambiguates truncation without changing locators', () => {
  const locators = [
    { role: 'link', name: 'Notifications let your community know when a streamer goes live' },
    { role: 'link', name: 'Notifications let your community receive new videos' },
    { role: 'button', name: 'Save changes' },
    { role: 'link', name: 'Browse all available public posts today' },
  ];
  const facts = evidence(locators);
  const first = observedPages(facts);
  expect(first).toEqual(observedPages(facts.toReversed()));
  const elements = first.pages[0]?.elements ?? [];
  expect(elements).toHaveLength(4);
  expect(elements.map(({ locator }) => locator.name).toSorted()).toEqual(
    locators.map(({ name }) => name).toSorted(),
  );
  expect(elements.find(({ locator }) => locator.name === 'Save changes')?.id).toBe(
    'element-button-save-changes',
  );
  expect(elements.find(({ locator }) => locator.name.startsWith('Browse'))?.id).toBe(
    'element-link-browse-all-available-public',
  );
  const collisions = elements.filter(({ locator }) => locator.name.startsWith('Notifications'));
  expect(new Set(collisions.map(({ id }) => id)).size).toBe(2);
  for (const element of collisions) {
    expect(element.id).toMatch(/^element-link-notifications-let-your-community-[0-9a-f]{12}$/);
    expect(element.locator).toEqual({
      by: 'role',
      role: 'link',
      name: element.locator.name,
      exact: true,
    });
  }
  expect(first.diagnostics).toEqual([]);
});

it('omits a final identifier collision rather than mapping a locator incorrectly', () => {
  const first = { role: 'button', name: 'One two three four alpha' };
  const second = { role: 'button', name: 'One two three four beta' };
  const hash = createHash('sha256')
    .update(JSON.stringify({ by: 'role', ...first, exact: true }))
    .digest('hex')
    .slice(0, 12);
  const result = observedPages(
    evidence([first, second, { role: 'button one two three four', name: hash }]),
  );
  expect(result.pages[0]?.elements.map(({ locator }) => locator.name)).toEqual([second.name]);
  expect(result.diagnostics).toContainEqual(
    expect.objectContaining({ code: 'WEB-LOCATOR-ID-COLLISION' }),
  );
});

it('still omits locators whose full identifiers normalize identically', () => {
  const result = observedPages(
    evidence([
      { role: 'button', name: 'A B' },
      { role: 'button', name: 'A-B' },
    ]),
  );
  expect(result.pages[0]?.elements).toEqual([]);
  expect(result.diagnostics).toContainEqual(
    expect.objectContaining({ code: 'WEB-LOCATOR-ID-COLLISION' }),
  );
});

it('associates encoded element identities with the correct observed page', () => {
  const sources = ['http://example.test/first-element-page', 'http://example.test/second'] as const;
  const values = [
    { role: 'button', name: 'first-element-action' },
    { role: 'link', name: 'second-element-action' },
  ];
  const facts: WebEvidence[] = values.flatMap((value, index) => {
    const pageSource = index === 0 ? sources[0] : sources[1];
    const subject = `${pageSource}#page-${index}`;
    const observed = { kind: 'observed' as const, source: pageSource };
    return [
      { kind: 'page' as const, subject, value: true, provenance: observed },
      {
        kind: 'element' as const,
        subject: `${subject}-element-${encodeURIComponent(JSON.stringify([value.role, value.name]))}`,
        value,
        provenance: observed,
      },
    ];
  });
  const result = observedPages(facts);
  expect(
    result.pages.map(({ path, elements }) => ({
      path,
      elements: elements.map((element) => ({
        locator: element.locator,
        provenance: element.provenance,
      })),
    })),
  ).toEqual([
    {
      path: '/first-element-page',
      elements: [
        {
          locator: { by: 'role', ...values[0], exact: true },
          provenance: { kind: 'observed', source: sources[0] },
        },
      ],
    },
    {
      path: '/second',
      elements: [
        {
          locator: { by: 'role', ...values[1], exact: true },
          provenance: { kind: 'observed', source: sources[1] },
        },
      ],
    },
  ]);
  expect(result.diagnostics).toEqual([]);
});

it('omits genuinely different paths that collide on a page identifier', () => {
  const facts: WebEvidence[] = ['/a-b', '/a/b'].map((path, index) => {
    const pageSource = `http://example.test${path}`;
    return {
      kind: 'page',
      subject: `${pageSource}#page-${index}`,
      value: true,
      provenance: { kind: 'observed', source: pageSource },
    };
  });
  const result = observedPages(facts);
  expect(result.pages).toEqual([]);
  expect(result.diagnostics).toContainEqual(
    expect.objectContaining({ code: 'WEB-PAGE-ID-COLLISION' }),
  );
});
