import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { Schema } from 'effect';
import { expect, it, vi } from 'vitest';
import type * as AddModule from '../../../src/add';
import { generateProjects } from '../../../src';

const consent = vi.hoisted(() => ({ questions: [] as string[] }));
vi.mock('../../../src/add', async (importOriginal) => {
  const actual = await importOriginal<typeof AddModule>();
  return {
    ...actual,
    terminal: async (question: string) => {
      consent.questions.push(question);
      return 'yes';
    },
  };
});
vi.mock('node:readline/promises', () => ({
  createInterface: () => {
    throw new Error('Consent terminal mock was not intercepted.');
  },
}));

const examples = [
  {
    directory: 'react-router-ssr',
    binding: 'routerSite',
    port: 3101,
    heading: 'Server-rendered React Router',
    button: 'app/routes/home.tsx',
  },
  {
    directory: 'next-ssr',
    binding: 'site',
    port: 3100,
    heading: 'Server-rendered Next.js',
    button: 'app/greeting.tsx',
  },
] as const;
type Example = (typeof examples)[number];

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((done, fail) => {
    server.once('error', (error: Error) => fail(error));
    server.listen(0, '127.0.0.1', done);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No TCP address');
  await new Promise<void>((done, fail) => {
    server.close((error?: Error) => (error ? fail(error) : done()));
  });
  return address.port;
}

const decodeManifest = Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.Json));

function parseManifest(content: string) {
  const value = decodeManifest(JSON.parse(content));
  const scripts = decodeManifest(value.scripts);
  const dependencies = decodeManifest(value.dependencies);
  if (typeof scripts.dev !== 'string') throw new Error('Invalid SSR example manifest');
  return {
    ...value,
    scripts: { ...scripts, dev: scripts.dev },
    dependencies,
  };
}

function createConsumer(fixture: Example, port: number): string {
  const cwd = mkdtempSync(resolve('examples', '.live-consumer-'));
  const skip = new Set([
    'node_modules',
    '.luqu',
    '.next',
    '.react-router',
    'build',
    'web-contract.json',
  ]);
  cpSync(resolve('examples', fixture.directory), cwd, {
    recursive: true,
    filter: (source) => !skip.has(basename(source)),
  });
  if (fixture.directory === 'react-router-ssr') {
    const require = createRequire(import.meta.url);
    const router = require.resolve('@react-router/dev/package.json');
    const isbot = require.resolve('isbot', { paths: [dirname(router)] });
    mkdirSync(join(cwd, 'node_modules'));
    symlinkSync(dirname(isbot), join(cwd, 'node_modules', 'isbot'), 'dir');
  } else {
    symlinkSync(
      resolve('examples', fixture.directory, 'node_modules'),
      join(cwd, 'node_modules'),
      'dir',
    );
  }
  const config = join(cwd, 'luqu.config.ts');
  const contents = readFileSync(config, 'utf8')
    .replace(`port: ${fixture.port},`, `port: ${port}, cwd: ${JSON.stringify(cwd)},`)
    .replace(
      "source: { kind: 'web', path: 'web-contract.json' }",
      "source: { kind: 'web', driver: 'playwright' }",
    );
  writeFileSync(config, contents);
  const manifest = join(cwd, 'package.json');
  const pkg = parseManifest(readFileSync(manifest, 'utf8'));
  if (fixture.directory === 'react-router-ssr') Object.assign(pkg.dependencies, { isbot: '^5' });
  pkg.scripts.dev = pkg.scripts.dev.replace(`--port ${fixture.port}`, `--port ${port}`);
  writeFileSync(manifest, JSON.stringify(pkg));
  return cwd;
}

async function withTTY<T>(run: () => Promise<T>): Promise<T> {
  const streams = [process.stdin, process.stderr];
  const descriptors = streams.map((stream) => Object.getOwnPropertyDescriptor(stream, 'isTTY'));
  for (const stream of streams)
    Object.defineProperty(stream, 'isTTY', { configurable: true, value: true });
  try {
    return await run();
  } finally {
    streams.forEach((stream, index) => {
      const descriptor = descriptors[index];
      if (descriptor) Object.defineProperty(stream, 'isTTY', descriptor);
      else Reflect.deleteProperty(stream, 'isTTY');
    });
  }
}

async function generateAndInspect(cwd: string, port: number): Promise<string> {
  const generation = withTTY(() => generateProjects({ cwd, generate: true }));
  let finished = false;
  void generation.then(
    () => {
      finished = true;
    },
    () => {
      finished = true;
    },
  );
  let html: string | undefined;
  while (html === undefined) {
    if (finished) break;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) html = await response.text();
    } catch {
      // The service has not started yet.
    }
    if (html === undefined && !finished) await delay(25);
  }
  await generation;
  if (html === undefined) throw new Error('The live SSR response was not observed.');
  return html;
}

function writeConsumer(cwd: string, binding: string): void {
  writeFileSync(
    join(cwd, 'consumer.ts'),
    `import { vitest } from 'luqu/vitest';\nimport lq from './luqu.config';\nlq.test(vitest)('consumer', { needs: ['${binding}'] }, async ({ ${binding} }) => {\n  const page = await ${binding}.client.open('page-root');\n  await page.click('element-button-greet');\n});\n`,
  );
  writeFileSync(
    join(cwd, 'tsconfig.json'),
    JSON.stringify({
      extends: resolve('tsconfig.base.json'),
      compilerOptions: { noEmit: true, types: ['node'] },
      files: ['luqu.config.ts', 'consumer.ts', `.luqu/${binding}/registry.d.ts`],
    }),
  );
}

function checkTypes(cwd: string) {
  return spawnSync(
    process.execPath,
    [
      resolve('node_modules/typescript/bin/tsc'),
      '--project',
      join(cwd, 'tsconfig.json'),
      '--pretty',
      'false',
    ],
    { cwd, encoding: 'utf8' },
  );
}

function checkOffline(cwd: string, binding: string): void {
  const bin = join(cwd, '.check-bin');
  const marker = join(cwd, 'unexpected-start');
  mkdirSync(bin);
  writeFileSync(join(bin, 'npm'), `#!/bin/sh\nprintf x > ${JSON.stringify(marker)}\nexit 1\n`, {
    mode: 0o755,
  });
  const check = () =>
    spawnSync(
      process.execPath,
      [resolve('packages/cli/dist/commands/bin.js'), 'generate', binding, '--check'],
      { cwd, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` } },
    );
  const current = check();
  expect(current.status).toBe(1);
  expect(current.stderr).toContain('Live web evidence was not checked offline');
  const artifact = join(cwd, '.luqu', binding, 'web.ts');
  const original = readFileSync(artifact, 'utf8');
  try {
    unlinkSync(artifact);
    const absent = check();
    expect(absent.status).toBe(1);
    expect(absent.stderr).toContain('Generated files are out of date');
    expect(absent.stderr).toContain('web.ts');
    writeFileSync(artifact, `${original}\n// Modified by consumer.\n`);
    const modified = check();
    expect(modified.status).toBe(1);
    expect(modified.stderr).toContain('modified');
    expect(readFileSync(artifact, 'utf8')).toContain('// Modified by consumer.');
  } finally {
    writeFileSync(artifact, original);
  }
  expect(existsSync(marker)).toBe(false);
}

function removeGreet(cwd: string, fixture: Example): void {
  const file = join(cwd, fixture.button);
  const source = readFileSync(file, 'utf8');
  const match = />\s*Greet\s*<\/button>/u;
  if (!match.test(source)) throw new Error('SSR example has no Greet button');
  writeFileSync(
    file,
    source.replace(match, (text) => text.replace('Greet', 'Welcome')),
  );
}

it.each(examples)(
  'generates and typechecks live $directory consumer semantics',
  async (fixture) => {
    const port = await freePort();
    const cwd = createConsumer(fixture, port);
    consent.questions.length = 0;
    try {
      const html = await generateAndInspect(cwd, port);
      expect(html).toContain(`<h1>${fixture.heading}</h1>`);
      expect(html).toContain('Greet</button>');
      expect(consent.questions).toHaveLength(1);
      expect(consent.questions[0]).toContain(`http://127.0.0.1:${port}/`);
      const generated = join(cwd, '.luqu', fixture.binding, 'web.ts');
      const first = readFileSync(generated, 'utf8');
      expect(first).toContain(fixture.heading);
      expect(first).toContain('element-button-greet');
      expect(readFileSync(join(cwd, '.luqu', fixture.binding, 'discovery.json'), 'utf8')).toContain(
        '"observed": true',
      );
      writeConsumer(cwd, fixture.binding);
      const valid = checkTypes(cwd);
      expect(valid.stderr + valid.stdout).toBe('');
      expect(valid.status).toBe(0);

      checkOffline(cwd, fixture.binding);
      expect(consent.questions).toHaveLength(1);
      removeGreet(cwd, fixture);
      await withTTY(() => generateProjects({ cwd, generate: true }));
      expect(consent.questions).toHaveLength(2);
      const second = readFileSync(generated, 'utf8');
      expect(second).toContain('element-button-welcome');
      expect(second).not.toContain('element-button-greet');
      const invalid = checkTypes(cwd);
      expect(invalid.status).not.toBe(0);
      expect(invalid.stdout + invalid.stderr).toContain('element-button-greet');
    } finally {
      rmSync(cwd, { force: true, recursive: true });
    }
  },
  120_000,
);
