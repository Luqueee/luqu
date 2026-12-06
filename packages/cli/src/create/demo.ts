import { spawn } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

const service = `import { createServer } from 'node:http';

createServer((_, response) => response.end('Hello, Luqu!'))
  .listen(Number(process.env.PORT ?? 3000), '127.0.0.1');
`;

const test = `import assert from 'node:assert/strict';
import { nodeTest } from 'luqu/node-test';
import lq from './luqu.config.ts';

const test = lq.test(nodeTest);
test('greets over HTTP', { needs: ['service'] }, async ({ service }) => {
  const response = await fetch(service.url);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'Hello, Luqu!');
});
`;

async function install(cwd: string, signal: AbortSignal): Promise<void> {
  const npm = process.env.npm_execpath;
  const usable =
    npm !== undefined &&
    basename(npm) === 'npm-cli.js' &&
    (await access(npm).then(
      () => true,
      () => false,
    ));
  const command = usable ? process.execPath : 'npm';
  const args = [
    ...(usable && npm !== undefined ? [npm] : []),
    'install',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
  ];
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { cwd, signal, stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`npm install failed with exit code ${code}`)),
    );
  });
}

async function packageVersion(): Promise<string> {
  const manifest: unknown = JSON.parse(
    await readFile(new URL('../../package.json', import.meta.url), 'utf8'),
  );
  if (
    typeof manifest !== 'object' ||
    manifest === null ||
    !('version' in manifest) ||
    typeof manifest.version !== 'string' ||
    manifest.version === ''
  ) {
    throw new Error('CLI package.json has no valid version');
  }
  return manifest.version;
}

async function createDirectory(parent: string): Promise<string> {
  const cwd = join(parent, 'luqu-demo');
  try {
    await mkdir(cwd);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST')
      throw new Error(`Cannot create demo: ${cwd} already exists; nothing was overwritten`, {
        cause: error,
      });
    throw error;
  }
  return cwd;
}

/** Creates a demo without replacing any existing path, then installs its pinned dependency. */
export async function createDemo(parent: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const version = await packageVersion();
  const cwd = await createDirectory(parent);
  await mkdir(join(cwd, 'service'));
  const files = {
    'package.json':
      JSON.stringify(
        {
          name: 'luqu-demo',
          private: true,
          type: 'module',
          scripts: { test: 'luqu test --runner=node:test' },
          devDependencies: { luqu: version },
        },
        null,
        2,
      ) + '\n',
    'service/package.json':
      JSON.stringify(
        {
          name: 'greeter',
          private: true,
          type: 'module',
          scripts: { start: 'node server.js' },
        },
        null,
        2,
      ) + '\n',
    'service/server.js': service,
    'greeting.test.ts': test,
  };
  for (const [file, contents] of Object.entries(files)) {
    await writeFile(join(cwd, file), contents, { flag: 'wx' });
  }
  await install(cwd, signal);
  return cwd;
}
