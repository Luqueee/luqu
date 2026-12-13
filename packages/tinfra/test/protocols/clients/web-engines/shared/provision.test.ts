import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  watch,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { execute } from '../../../../../src/protocols/clients/web-engines/lifecycle';
import { provisionChromium } from '../../../../../src/protocols/clients/web-engines/shared/provision';

let root = '';
let script = '';
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'tinfra-chromium-'));
  script = join(root, 'installer.mjs');
  vi.stubEnv('XDG_CACHE_HOME', root);
  await writeFile(
    script,
    `
    import { writeFileSync, chmodSync, renameSync } from 'node:fs';
    import { createServer } from 'node:net';
    import { join } from 'node:path';
    const [stage, mode, marker] = process.argv.slice(2);
    writeFileSync(join(stage, 'chrome'), 'complete executable');
    chmodSync(join(stage, 'chrome'), 0o700);
    if (mode === 'fail') process.exit(1);
    if (mode === 'wait') {
      createServer().listen(0, '127.0.0.1', () => {
        writeFileSync(marker + '.tmp', String(process.pid));
        renameSync(marker + '.tmp', marker);
      });
    }
  `,
  );
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(root, { force: true, recursive: true });
});
function install(mode = 'ok', signal?: AbortSignal) {
  return execute(
    provisionChromium({
      key: 'test-revision',
      executable: (file) => join(file, 'chrome'),
      install: (stage) => ({ entry: script, args: [stage, mode, join(root, 'started')] }),
    }),
    signal,
  );
}
const cache = () => join(root, 'tinfra', 'chromium');

it('concurrent first use publishes one complete revision and later uses it without the installer', async () => {
  const [first, second] = await Promise.all([install(), install()]);
  expect(first).toBe(second);
  expect(await readFile(first, 'utf8')).toBe('complete executable');
  expect(await readdir(cache())).toEqual(['test-revision']);
  await rm(script);
  expect(await install()).toBe(first);
});

it('does not publish an executable left by a failed installer and can retry', async () => {
  await expect(install('fail')).rejects.toThrow('Cannot provision Chromium');
  expect(await readdir(cache())).toEqual([]);
  expect(await readFile(await install(), 'utf8')).toBe('complete executable');
});

it('rejects a cache directory symlink before using its executable', async () => {
  const outside = join(root, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, 'chrome'), 'not an installed browser');
  await chmod(join(outside, 'chrome'), 0o700);
  await mkdir(cache(), { recursive: true });
  await symlink(outside, join(cache(), 'test-revision'), 'junction');
  await expect(install()).rejects.toThrow('Cannot provision Chromium');
  expect(await readFile(join(outside, 'chrome'), 'utf8')).toBe('not an installed browser');
});

it('cancels the installer before removing the unpublished revision', async () => {
  const signal = new AbortController();
  const ready = watch(root, { signal: signal.signal });
  try {
    const pending = install('wait', signal.signal);
    const settled = expect(pending).rejects.toThrow('stop provisioning');
    for await (const event of ready) if (event.filename === 'started') break;
    const pid = Number(await readFile(join(root, 'started'), 'utf8'));
    signal.abort(new Error('stop provisioning'));
    await settled;
    expect(() => process.kill(pid, 0)).toThrow(/ESRCH/);
    expect(await readdir(cache())).toEqual([]);
  } finally {
    signal.abort();
  }
});
