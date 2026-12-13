import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect } from 'effect';
import { afterEach, expect, it } from 'vitest';
import { prepareExample } from '../../src/consumer/prepare-example';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture(script: string) {
  const root = mkdtempSync(join(tmpdir(), 'tinfra-example-test-'));
  roots.push(root);
  for (const dir of ['examples/react-router-ssr/external', 'packages/example', 'tooling/policies'])
    mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ workspaces: ['packages/example'] }));
  writeFileSync(
    join(root, 'packages/example/package.json'),
    JSON.stringify({
      name: '@tinfra/example',
      exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
    }),
  );
  writeFileSync(
    join(root, 'tooling/policies/registry.json'),
    JSON.stringify({
      packages: [
        {
          name: '@tinfra/example',
          path: 'packages/example',
          dependencies: [],
          entryPoints: ['packages/example/src/index.ts'],
        },
      ],
    }),
  );
  const example = join(root, 'examples/react-router-ssr');
  writeFileSync(
    join(example, 'package.json'),
    JSON.stringify({ dependencies: { '@tinfra/example': '0.0.0' } }),
  );
  writeFileSync(
    join(example, 'external/package-lock.json'),
    JSON.stringify({ packages: { '': {} } }),
  );
  const npm = join(root, 'npm.cjs');
  writeFileSync(npm, script);
  return { root, example, npm };
}

it('links the workspace and refuses to replace an existing installation', async () => {
  const { root, example, npm } = fixture("require('node:fs').mkdirSync('node_modules')");
  await Effect.runPromise(prepareExample(root, process.execPath, npm));
  expect(
    readFileSync(join(example, 'node_modules/@tinfra/example/package.json'), 'utf8'),
  ).toContain('@tinfra/example');
  writeFileSync(join(example, 'node_modules/sentinel'), 'keep');
  await expect(Effect.runPromise(prepareExample(root, process.execPath, npm))).rejects.toThrow();
  expect(readFileSync(join(example, 'node_modules/sentinel'), 'utf8')).toBe('keep');
});

it('accepts a project reached through a symlinked parent', async () => {
  const { root, example, npm } = fixture("require('node:fs').mkdirSync('node_modules')");
  const alias = `${root}-alias`;
  symlinkSync(root, alias, 'junction');
  roots.push(alias);
  await Effect.runPromise(prepareExample(alias, process.execPath, npm));
  expect(existsSync(join(example, 'node_modules/@tinfra/example/package.json'))).toBe(true);
});

it('cleans a partially installed owned directory after npm fails', async () => {
  const { root, example, npm } = fixture(
    "const fs=require('node:fs'); fs.mkdirSync('node_modules'); fs.writeFileSync('node_modules/partial','x'); process.exit(23)",
  );
  await expect(Effect.runPromise(prepareExample(root, process.execPath, npm))).rejects.toThrow(
    'exit code 23',
  );
  expect(existsSync(join(example, 'node_modules'))).toBe(false);
});

it('rejects a lock that could spawn a git process', async () => {
  const { root, example, npm } = fixture(
    "require('node:fs').writeFileSync('../../../../started','')",
  );
  writeFileSync(
    join(example, 'external/package-lock.json'),
    JSON.stringify({
      packages: { '': { dependencies: { unsafe: 'git+https://example.test/repo.git' } } },
    }),
  );
  await expect(Effect.runPromise(prepareExample(root, process.execPath, npm))).rejects.toThrow(
    'non-registry dependency',
  );
  expect(existsSync(join(root, 'started'))).toBe(false);
  expect(existsSync(join(example, 'node_modules'))).toBe(false);
});

it('waits for npm to exit before cleaning on cancellation', async () => {
  const { root, example, npm } = fixture(
    "require('node:fs').writeFileSync('started',String(process.pid)); setInterval(()=>{},1000)",
  );
  const controller = new AbortController();
  const result = Effect.runPromise(prepareExample(root, process.execPath, npm), {
    signal: controller.signal,
  });
  let stage = '';
  for (let i = 0; i < 200; i++) {
    const modules = join(example, 'node_modules');
    if (existsSync(modules)) {
      const name = readdirSync(modules).find((entry) => entry.startsWith('.prepare-'));
      if (name && existsSync(join(modules, name, 'started'))) {
        stage = join(modules, name);
        break;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  expect(stage).not.toBe('');
  const pid = Number(readFileSync(join(stage, 'started'), 'utf8'));
  controller.abort();
  await expect(result).rejects.toThrow();
  expect(() => process.kill(pid, 0)).toThrow();
  expect(existsSync(join(example, 'node_modules'))).toBe(false);
});
