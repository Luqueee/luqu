import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { expect, it } from 'vitest';

function dependencyNames(value: unknown): string[] {
  if (value === undefined) return [];
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('Invalid package dependency map');
  return Object.keys(value);
}

function findDependency(source: string, name: string): string | undefined {
  let parent = source;
  while (true) {
    const candidate = join(parent, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return realpathSync(candidate);
    const next = dirname(parent);
    if (next === parent) return undefined;
    parent = next;
  }
}

function copyDependencies(source: string, target: string, ancestors: Set<string>) {
  const manifest: unknown = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest))
    throw new Error(`Invalid package manifest: ${source}`);
  const optional = dependencyNames(
    'optionalDependencies' in manifest ? manifest.optionalDependencies : undefined,
  );
  const required = dependencyNames('dependencies' in manifest ? manifest.dependencies : undefined);
  for (const name of new Set([...required, ...optional])) {
    const found = findDependency(source, name);
    if (!found) {
      if (optional.includes(name)) continue;
      throw new Error(`Missing workspace dependency ${name} required by ${source}`);
    }
    if (ancestors.has(found)) continue;
    const dependency = join(target, 'node_modules', name);
    mkdirSync(dirname(dependency), { recursive: true });
    cpSync(found, dependency, {
      recursive: true,
      dereference: true,
      filter: (path) => path === found || basename(path) !== 'node_modules',
    });
    copyDependencies(found, dependency, new Set([...ancestors, found]));
  }
}

function typecheck(consumer: string, root: string) {
  writeFileSync(
    join(consumer, 'check.ts'),
    `
import { playwright, puppeteer, launch } from '@luqu/web';
import type { WebDriver } from '@luqu/web';
const a: WebDriver = playwright();
const b: WebDriver = puppeteer();
async function check() {
  const native: unknown = (await (await launch(a)).page({baseUrl: 'http://fixture.test'})).native;
  return [native, b];
}
void check;
`,
  );
  execFileSync(
    'node',
    [
      join(root, 'node_modules/typescript/bin/tsc'),
      '--noEmit',
      '--strict',
      '--module',
      'nodenext',
      '--moduleResolution',
      'nodenext',
      '--target',
      'esnext',
      join(consumer, 'check.ts'),
    ],
    { cwd: consumer, stdio: 'pipe' },
  );
}

function packWorkspace(directory: string, archive: string) {
  execFileSync('bun', ['pm', 'pack', '--filename', archive, '--ignore-scripts'], {
    cwd: directory,
    stdio: 'pipe',
  });
  return archive;
}

// Run against a packed, installed consumer, outside the workspace's node_modules tree.
it('cold imports without the peer and reports missing peer and browser without downloading', () => {
  const root = resolve(import.meta.dirname, '../../../..');
  const temp = mkdtempSync(join(tmpdir(), 'luqu-web-consumer-'));
  const npmEnv = {
    ...process.env,
    npm_config_cache: join(temp, 'npm-cache'),
    npm_config_offline: 'true',
  };
  try {
    const pack = (directory: string) => {
      const filename = execFileSync(
        'npm',
        ['pack', '--silent', '--ignore-scripts', '--pack-destination', temp],
        { cwd: directory, encoding: 'utf8', env: npmEnv },
      ).trim();
      return join(temp, filename);
    };
    const web = packWorkspace(join(root, 'packages/web'), join(temp, 'web.tgz'));
    const discovery = packWorkspace(
      join(root, 'packages/discovery/core'),
      join(temp, 'discovery.tgz'),
    );
    const effect = pack(realpathSync(join(root, 'packages/web/node_modules/effect')));
    const peer = pack(realpathSync(join(root, 'packages/web/node_modules/playwright-core')));
    const puppeteerSource = realpathSync(join(root, 'packages/web/node_modules/puppeteer-core'));
    const puppeteerPeer = pack(puppeteerSource);
    const consumer = join(temp, 'consumer');
    const browsers = join(temp, 'browsers');
    mkdirSync(consumer);
    mkdirSync(browsers);
    writeFileSync(
      join(consumer, 'package.json'),
      JSON.stringify({ private: true, type: 'module' }),
    );
    const npm = (...args: string[]) =>
      execFileSync(
        'npm',
        ['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', ...args],
        { cwd: consumer, stdio: 'pipe', env: npmEnv },
      );
    npm(web, discovery, effect);
    typecheck(consumer, root);
    const script = join(consumer, 'check.mjs');
    writeFileSync(
      script,
      `
import assert from 'node:assert/strict';
const missingPeer = process.argv[2] === 'peer';
// Dynamic import is the boundary under test: no peer must be needed at import time.
if (missingPeer) {
  assert.throws(() => import.meta.resolve('playwright-core'), {code: 'ERR_MODULE_NOT_FOUND'});
  assert.throws(() => import.meta.resolve('puppeteer-core'), {code: 'ERR_MODULE_NOT_FOUND'});
}
const {playwright, puppeteer} = await import('@luqu/web');
if (process.argv[2] === 'puppeteer') {
  assert.throws(() => import.meta.resolve('playwright-core'), {code: 'ERR_MODULE_NOT_FOUND'});
  await assert.rejects(puppeteer().launch({}, {signal: new AbortController().signal}), /install chrome|PUPPETEER_EXECUTABLE_PATH/i);
} else {
  const promise = playwright().launch({}, {signal: new AbortController().signal});
  await assert.rejects(promise, missingPeer ? /npm install playwright-core@1\\.58\\.2/i : /npx playwright-core install chromium/i);
  await assert.rejects(puppeteer().launch({}, {signal: new AbortController().signal}), /puppeteer-core/i);
}
`,
    );
    const node = (mode: string) =>
      execFileSync('node', [script, mode], {
        cwd: consumer,
        env: {
          ...process.env,
          PLAYWRIGHT_BROWSERS_PATH: browsers,
          PUPPETEER_EXECUTABLE_PATH: join(browsers, 'missing-chromium'),
          PUPPETEER_CACHE_DIR: browsers,
        },
        stdio: 'pipe',
      });
    node('peer');
    expect(readdirSync(browsers)).toEqual([]);
    npm(peer);
    typecheck(consumer, root);
    expect(peer.endsWith('playwright-core-1.58.2.tgz')).toBe(true);
    node('browser');
    expect(readdirSync(browsers)).toEqual([]);
    execFileSync(
      'npm',
      ['uninstall', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', 'playwright-core'],
      { cwd: consumer, stdio: 'pipe', env: npmEnv },
    );
    // Install the packed peer with its workspace-resolved dependency tree, not npm's cache.
    const destination = join(consumer, 'node_modules/puppeteer-core');
    mkdirSync(destination, { recursive: true });
    execFileSync('tar', ['-xzf', puppeteerPeer, '--strip-components=1', '-C', destination]);
    copyDependencies(puppeteerSource, destination, new Set([puppeteerSource]));
    expect(() => realpathSync(join(consumer, 'node_modules/playwright-core'))).toThrow();
    typecheck(consumer, root);
    node('puppeteer');
    expect(readdirSync(browsers)).toEqual([]);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}, 30_000);
