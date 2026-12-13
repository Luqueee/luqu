import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { engineShapeDiagnostics } from '../../../src/validation/project-rules/engines';

const roots: string[] = [];
const resource = 'export const db = defineContainerResource({});\n';
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(os.tmpdir(), 'tinfra-engines-'));
  roots.push(root);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  return root;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const p = 'packages/tinfra';
const good = {
  [`${p}/src/infrastructure/engines/box/index.ts`]: '',
  [`${p}/src/infrastructure/engines/box/box.ts`]: '',
  [`${p}/src/infrastructure/engines/box/cli/index.ts`]: '',
  [`${p}/src/infrastructure/engines/box/cli/runtime.ts`]: '',
  [`${p}/src/infrastructure/engines/box/cli/adapter.ts`]: '',
  [`${p}/test/infrastructure/engines/box/cli/runtime.test.ts`]: '',
  [`${p}/src/infrastructure/resources/index.ts`]: "export { db } from './dbs/db';\n",
  [`${p}/src/infrastructure/resources/dbs/db.ts`]: resource,
  [`${p}/test/infrastructure/resources/dbs/db.test.ts`]: '',
};
const web = 'packages/tinfra/src/protocols/clients/web-engines';
const browser = {
  [`${web}/index.ts`]: '',
  [`${web}/lifecycle.ts`]: '',
  [`${web}/shared/chromium-semantic.ts`]: '',
  [`${web}/shared/installer.ts`]: '',
  [`${web}/shared/provision.ts`]: '',
  [`${web}/puppeteer/locators.ts`]: '',
  ...Object.fromEntries(
    ['playwright', 'puppeteer', 'another-engine'].flatMap((engine) =>
      (engine === 'another-engine'
        ? ['another-engine-driver', 'another-engine-events', 'another-engine-page']
        : ['driver', 'event', 'page']
      ).map((file) => [`${web}/${engine}/${file}.ts`, '']),
    ),
  ),
};
const without = (files: Record<string, string>, key: string) =>
  Object.fromEntries(Object.entries(files).filter(([file]) => file !== key));
const rules = (files: Record<string, string>) =>
  engineShapeDiagnostics(fixture(files)).map((d) => `${d.ruleId} ${d.path}`);

it('accepts engines and resources with the standard shape', () => {
  expect(rules(good)).toEqual([]);
});

it('accepts the private browser engines alongside standard engines', () => {
  expect(rules({ ...good, ...browser })).toEqual([]);
});

it('allows optional locator modules symmetrically and validates the shared adapter', () => {
  expect(rules({ ...browser, [`${web}/playwright/locators.ts`]: '' })).toEqual([]);
  expect(rules(without(browser, `${web}/shared/chromium-semantic.ts`))).toEqual([
    `ENGINE-001 ${web}/shared`,
  ]);
  expect(rules({ ...browser, [`${web}/shared/other.ts`]: '' })).toEqual([
    `ENGINE-001 ${web}/shared/other.ts`,
  ]);
  expect(
    rules({
      ...without(browser, `${web}/shared/chromium-semantic.ts`),
      [`${web}/shared/other.ts`]: '',
    }).toSorted(),
  ).toEqual([`ENGINE-001 ${web}/shared`, `ENGINE-001 ${web}/shared/other.ts`].toSorted());
});

it('requires the browser engines root files', () => {
  for (const file of ['index', 'lifecycle']) {
    expect(rules(without(browser, `${web}/${file}.ts`))).toEqual([`ENGINE-001 ${web}`]);
  }
});

it('requires all three implementation files in each browser engine folder', () => {
  for (const engine of ['playwright', 'puppeteer', 'another-engine']) {
    const files =
      engine === 'another-engine'
        ? ['another-engine-driver', 'another-engine-events', 'another-engine-page']
        : ['driver', 'event', 'page'];
    for (const file of files) {
      expect(rules(without(browser, `${web}/${engine}/${file}.ts`))).toEqual([
        `ENGINE-001 ${web}/${engine}`,
      ]);
    }
  }
});

it('rejects extra browser engine files and folders', () => {
  const files = {
    ...browser,
    [`${web}/engines-page-enumeration.ts`]: '',
    [`${web}/other/other-driver.ts`]: '',
    [`${web}/playwright/index.ts`]: '',
    [`${web}/puppeteer/nested/extra.ts`]: '',
    [`${web}/puppeteer/extra.json`]: '',
  };
  expect(rules(files).toSorted()).toEqual(
    [
      `ENGINE-001 ${web}/engines-page-enumeration.ts`,
      `ENGINE-001 ${web}/other`,
      `ENGINE-001 ${web}/other`,
      `ENGINE-001 ${web}/playwright/index.ts`,
      `ENGINE-001 ${web}/puppeteer/extra.json`,
      `ENGINE-001 ${web}/puppeteer/nested`,
    ].toSorted(),
  );
});

it('rejects legacy browser file names', () => {
  const files = {
    ...browser,
    [`${web}/engines-lifecycle.ts`]: '',
    ...Object.fromEntries(
      ['playwright', 'puppeteer'].flatMap((engine) =>
        ['driver', 'events', 'page'].map((file) => [`${web}/${engine}/${engine}-${file}.ts`, '']),
      ),
    ),
  };
  expect(rules(files).toSorted()).toEqual(
    [
      `ENGINE-001 ${web}/engines-lifecycle.ts`,
      ...['playwright', 'puppeteer'].flatMap((engine) =>
        ['driver', 'events', 'page'].map(
          (file) => `ENGINE-001 ${web}/${engine}/${engine}-${file}.ts`,
        ),
      ),
    ].toSorted(),
  );
});

it('does not allow browser engine files in another package', () => {
  const files = {
    [`${p}/src/infrastructure/engines/box/driver.ts`]: '',
    [`${p}/src/infrastructure/engines/box/events.ts`]: '',
    [`${p}/src/infrastructure/engines/box/page.ts`]: '',
  };
  expect(rules(files).toSorted()).toEqual(
    [
      `ENGINE-001 ${p}/src/infrastructure/engines/box`,
      `ENGINE-001 ${p}/src/infrastructure/engines/box`,
      `ENGINE-001 ${p}/src/infrastructure/engines/box/driver.ts`,
      `ENGINE-001 ${p}/src/infrastructure/engines/box/events.ts`,
      `ENGINE-001 ${p}/src/infrastructure/engines/box/page.ts`,
    ].toSorted(),
  );
});

it('rejects a transport that misses adapter.ts or invents a file name', () => {
  const files = {
    ...without(good, `${p}/src/infrastructure/engines/box/cli/adapter.ts`),
    [`${p}/src/infrastructure/engines/box/cli/helpers.ts`]: '',
  };
  expect(rules(files)).toEqual([
    `ENGINE-002 ${p}/src/infrastructure/engines/box/cli`,
    `ENGINE-002 ${p}/src/infrastructure/engines/box/cli/helpers.ts`,
  ]);
});

it('requires the factory named like the engine and the mirrored tests', () => {
  const files = {
    ...without(good, `${p}/src/infrastructure/engines/box/box.ts`),
    [`${p}/src/infrastructure/engines/box/cli/loader.ts`]: '',
  };
  expect(rules(files)).toEqual([
    `ENGINE-001 ${p}/src/infrastructure/engines/box`,
    `ENGINE-003 ${p}/test/infrastructure/engines/box/cli/loader.test.ts`,
  ]);
});

it('requires one defineContainerResource per resource file, listed in the catalog and tested', () => {
  const files = {
    ...without(good, `${p}/test/infrastructure/resources/dbs/db.test.ts`),
    [`${p}/src/infrastructure/resources/dbs/db.ts`]: `${resource}export const other = 1;\n`,
    [`${p}/src/infrastructure/resources/index.ts`]: '',
  };
  expect(rules(files)).toEqual([
    `RESOURCE-001 ${p}/src/infrastructure/resources/dbs/db.ts`,
    `RESOURCE-002 ${p}/src/infrastructure/resources/index.ts`,
    `RESOURCE-003 ${p}/test/infrastructure/resources/dbs/db.test.ts`,
  ]);
});
