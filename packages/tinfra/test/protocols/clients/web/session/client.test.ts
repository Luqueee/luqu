import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it } from 'vitest';
import { webClient } from '../../../../../src/protocols/clients/web';
import { memoryDriver } from '../driver/memory';
import type { MemoryDriver } from '../driver/memory';

declare module '../../../../../src/protocols/clients/web/session/client' {
  interface WebModels {
    fixture: { readonly home: { readonly elements: { readonly greet: {} } } };
  }
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function actionDriver(memory: MemoryDriver, calls: unknown[]) {
  return {
    ...memory.driver,
    async launch(
      options: Parameters<typeof memory.driver.launch>[0],
      context: Parameters<typeof memory.driver.launch>[1],
    ) {
      const browser = await memory.driver.launch(options, context);
      return {
        ...browser,
        async newContext() {
          const isolated = await browser.newContext();
          return {
            ...isolated,
            async newPage() {
              const page = await isolated.newPage();
              return {
                ...page,
                locate(locator: Parameters<typeof page.locate>[0]) {
                  calls.push(locator);
                  return {
                    async fill(value: string) {
                      calls.push(value);
                    },
                    async click() {
                      calls.push('click');
                    },
                    async text() {
                      return 'Hello Ada';
                    },
                    async waitFor() {},
                  };
                },
              };
            },
          };
        },
      };
    },
  };
}

it('loads only on acquisition, isolates pages and releases browser contexts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'tinfra-web-client-'));
  const directory = join(root, '.tinfra', 'fixture');
  const source = '{"model":true}';
  const model = JSON.stringify({
    home: { path: '/', elements: { greet: { by: 'text', text: 'Hello' } } },
  });
  const files = { 'web.json': model, 'web.ts': '', 'registry.d.ts': '' };
  try {
    const memory = memoryDriver();
    const calls: unknown[] = [];
    const driver = actionDriver(memory, calls);
    const factory = webClient({ driver, model: 'fixture', root: pathToFileURL(`${root}/`) });
    expect(memory.open()).toBe(0);
    await mkdir(directory, { recursive: true });
    await writeFile(join(root, 'source.json'), source);
    for (const [name, content] of Object.entries(files))
      await writeFile(join(directory, name), content);
    await writeFile(
      join(directory, 'tinfra-manifest.json'),
      JSON.stringify({
        version: 1,
        generator: 'tinfra-web-model-2',
        sources: [{ id: 'source.json', sha256: digest(source) }],
        files: Object.fromEntries(
          Object.entries(files).map(([name, content]) => [name, digest(content)]),
        ),
      }),
    );
    const context = { signal: new AbortController().signal };
    const first = await factory({ url: 'http://localhost:3000' }, context);
    const second = await factory({ url: 'http://localhost:3000' }, context);
    const home = await first.open('home');
    await home.fill('greet', 'Ada');
    await home.click('greet');
    expect(await home.text('greet')).toBe('Hello Ada');
    expect(calls).toEqual([
      { by: 'text', text: 'Hello' },
      'Ada',
      { by: 'text', text: 'Hello' },
      'click',
      { by: 'text', text: 'Hello' },
    ]);
    await second.open('home');
    expect(memory.open()).toBe(4);
    await first[Symbol.asyncDispose]();
    expect(memory.open()).toBe(2);
    await second[Symbol.asyncDispose]();
    expect(memory.open()).toBe(0);
    const failing = memoryDriver({ newPageFails: true });
    const failedFactory = webClient({
      driver: failing.driver,
      model: 'fixture',
      root: pathToFileURL(`${root}/`),
    });
    const failedClient = await failedFactory({ url: 'http://localhost:3000' }, context);
    await expect(failedClient.open('home')).rejects.toThrow('newPage failed');
    expect(failing.open()).toBe(1);
    await failedClient[Symbol.asyncDispose]();
    expect(failing.open()).toBe(0);
    const controller = new AbortController();
    const cancelled = await factory(
      { url: 'http://localhost:3000' },
      { signal: controller.signal },
    );
    controller.abort(new Error('cancelled'));
    await expect(cancelled.open('home')).rejects.toThrow('cancelled');
    expect(memory.open()).toBe(1);
    await cancelled[Symbol.asyncDispose]();
    await expect(
      factory({ url: 'http://localhost:3000' }, { ...context, outputRoot: 'missing' }),
    ).rejects.toThrow('stale');
    await expect(
      factory({ url: 'http://localhost:3000' }, { ...context, outputRoot: '../outside' }),
    ).rejects.toThrow('stale');
    await symlink('.tinfra', join(root, 'linked'));
    await expect(
      factory({ url: 'http://localhost:3000' }, { ...context, outputRoot: 'linked' }),
    ).rejects.toThrow('stale');
    await expect(
      factory({ url: 'http://localhost:3000' }, { ...context, outputProject: tmpdir() }),
    ).rejects.toThrow('stale');
    expect(memory.open()).toBe(0);
    await writeFile(join(root, 'source.json'), 'changed');
    await expect(factory({ url: 'http://localhost:3000' }, context)).rejects.toThrow('stale');
    expect(memory.open()).toBe(0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
