import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Effect } from 'effect';
import type * as BrowserTools from '@puppeteer/browsers';
import type { BrowserPlatform } from '@puppeteer/browsers';
import { attempt } from '../../web/driver';
import type { InstallerCommand } from './installer';

export function loadBrowserTools() {
  return attempt(() => import('@puppeteer/browsers')).pipe(
    Effect.mapError(
      (cause) =>
        new Error(
          'Missing or broken Tinfra dependency "@puppeteer/browsers"; repair your Tinfra installation',
          { cause },
        ),
    ),
  );
}

export function chromeForTesting(
  browsers: typeof BrowserTools,
  platform: BrowserPlatform,
  buildId: string,
) {
  const executable = (root: string) =>
    browsers.computeExecutablePath({
      cacheDir: root,
      browser: browsers.Browser.CHROME,
      platform,
      buildId,
    });
  const install = (stage: string): InstallerCommand => ({
    entry: join(
      dirname(createRequire(import.meta.url).resolve('@puppeteer/browsers')),
      'main-cli.js',
    ),
    args: ['install', `chrome@${buildId}`, '--platform', platform, '--path', stage],
  });
  return { executable, install };
}
