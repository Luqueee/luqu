import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { checkProjects, generateProjects } from '../../src';

const contract = {
  version: 1,
  protocol: 'web',
  pages: [
    {
      id: 'home',
      path: '/',
      provenance: { kind: 'declared', source: 'web.json' },
      elements: [
        {
          id: 'login',
          provenance: { kind: 'declared', source: 'web.json' },
          locator: { by: 'role', role: 'button', name: 'Log in' },
        },
      ],
    },
  ],
};

async function prepareTypedConsumer(cwd: string) {
  await writeFile(
    join(cwd, 'typed.ts'),
    [
      "import { webClient } from '@luqu/web';",
      "import type { WebDriver } from '@luqu/web';",
      'declare const driver: WebDriver;',
      "const factory = webClient({ driver, model: 'site', root: new URL('.', import.meta.url) });",
      "const client = await factory({url:'http://localhost'}, {signal: new AbortController().signal});",
      "const home = await client.open('home');",
      "await home.click('login');",
    ].join('\n'),
  );
  await writeFile(
    join(cwd, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        noEmit: true,
        skipLibCheck: true,
        strict: true,
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        lib: ['ESNext', 'DOM'],
        types: ['node'],
        typeRoots: [resolve('node_modules/@types')],
        paths: { '@luqu/web': [resolve('packages/web/src/index.ts')] },
      },
      files: ['typed.ts', '.luqu/site/registry.d.ts'],
    }),
  );
  await writeFile(
    join(cwd, 'tsconfig.consumer.json'),
    JSON.stringify({ extends: './tsconfig.json', files: ['consumer.ts'] }),
  );
  return () =>
    spawnSync(resolve('node_modules/.bin/tsc'), ['-p', 'tsconfig.json'], {
      cwd,
      encoding: 'utf8',
    });
}

it('checks without writing, writes a typed model and protects owned files', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'luqu-web-'));
  try {
    await writeFile(join(cwd, 'package.json'), '{"type":"module"}');
    await writeFile(join(cwd, 'web.json'), JSON.stringify(contract));
    const entry = resolve('packages/luqu/src/index.ts');
    await writeFile(
      join(cwd, 'luqu.config.ts'),
      `import { luqu, external } from ${JSON.stringify(entry)};\nexport default luqu.bind('site', external({url:'http://127.0.0.1:1'}), {source:{kind:'web',path:'web.json'}});`,
    );
    expect(await checkProjects({ cwd })).toEqual([
      {
        project: 'site',
        stale: [
          '.luqu/site/luqu-manifest.json',
          '.luqu/site/registry.d.ts',
          '.luqu/site/web.json',
          '.luqu/site/web.ts',
        ],
      },
    ]);
    const bin = resolve('packages/cli/dist/commands/bin.js');
    const run = (...args: string[]) => spawnSync('node', [bin, ...args], { cwd, encoding: 'utf8' });
    const missing = run('generate', 'site', '--check');
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('.luqu/site/web.ts');
    await expect(readFile(join(cwd, '.luqu/site/web.ts'))).rejects.toThrow();
    const written = run('generate', 'site');
    expect(written.status, written.stderr).toBe(0);
    expect(await checkProjects({ cwd })).toEqual([{ project: 'site', stale: [] }]);
    expect(run('generate', 'site', '--check').status).toBe(0);
    const model = join(cwd, '.luqu/site/web.ts');
    const original = await readFile(model, 'utf8');
    expect(await readFile(join(cwd, '.luqu/site/registry.d.ts'), 'utf8')).toContain(
      '"site": typeof web',
    );
    const typed = await prepareTypedConsumer(cwd);
    const typedResult = typed();
    expect(typedResult.status, typedResult.stdout + typedResult.stderr).toBe(0);
    const consumer = `import { web } from './.luqu/site/web';\nconst role: 'button' = web.home.elements.login.role;\n`;
    await writeFile(join(cwd, 'consumer.ts'), consumer);
    const typecheck = () =>
      spawnSync(resolve('node_modules/.bin/tsc'), ['-p', 'tsconfig.consumer.json'], {
        cwd,
        encoding: 'utf8',
      });
    const types = typecheck();
    expect(types.status, types.stdout + types.stderr).toBe(0);
    await writeFile(join(cwd, 'consumer.ts'), `${consumer}web.home.elements.removed;\n`);
    const unknown = typecheck();
    expect(unknown.status).not.toBe(0);
    expect(unknown.stdout).toContain("Property 'removed' does not exist");
    await writeFile(join(cwd, 'consumer.ts'), consumer);
    await writeFile(
      join(cwd, 'web.json'),
      JSON.stringify({ ...contract, pages: [{ ...contract.pages[0], elements: [] }] }),
    );
    expect((await checkProjects({ cwd }))[0]?.stale).toContain('.luqu/site/web.ts');
    expect(await readFile(model, 'utf8')).toBe(original);
    await generateProjects({ cwd });
    expect(typed().status).not.toBe(0);
    const removed = typecheck();
    expect(removed.status).not.toBe(0);
    expect(removed.stdout).toContain("Property 'login' does not exist");
    await writeFile(join(cwd, 'web.json'), JSON.stringify(contract));
    await generateProjects({ cwd });
    await writeFile(model, original + '// edited\n');
    expect((await checkProjects({ cwd }))[0]?.stale).toContain('.luqu/site/web.ts');
    await expect(generateProjects({ cwd })).rejects.toThrow('modified file');
    expect(await readFile(model, 'utf8')).toBe(original + '// edited\n');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}, 30_000);

it('refuses handwritten outputs, symbolic links and traversal', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'luqu-web-safe-'));
  try {
    await writeFile(join(cwd, 'package.json'), '{"type":"module"}');
    await writeFile(join(cwd, 'web.json'), JSON.stringify(contract));
    const entry = resolve('packages/luqu/src/index.ts');
    const config = (path: string) =>
      `import { luqu, external } from ${JSON.stringify(entry)}; export default luqu.bind('site', external({url:'http://127.0.0.1:1'}), {source:{kind:'web',path:${JSON.stringify(path)}}});`;
    await writeFile(join(cwd, 'luqu.config.ts'), config('web.json'));
    await mkdir(join(cwd, '.luqu/site'), { recursive: true });
    await writeFile(join(cwd, '.luqu/site/web.ts'), 'handwritten');
    await expect(generateProjects({ cwd })).rejects.toThrow();
    expect(await readFile(join(cwd, '.luqu/site/web.ts'), 'utf8')).toBe('handwritten');
    await rm(join(cwd, '.luqu/site'), { recursive: true });
    await symlink(cwd, join(cwd, '.luqu/site'));
    await expect(checkProjects({ cwd })).rejects.toThrow();
    await writeFile(join(cwd, 'luqu.config.ts'), config('../outside.json'));
    await rm(join(cwd, '.luqu/site'));
    await expect(checkProjects({ cwd })).rejects.toThrow('inside the project');
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

it('rejects a web source linked outside the project', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'luqu-web-project-'));
  const outside = await mkdtemp(join(tmpdir(), 'luqu-web-outside-'));
  try {
    await writeFile(join(cwd, 'package.json'), '{"type":"module"}');
    await writeFile(join(outside, 'web.json'), JSON.stringify(contract));
    await symlink(join(outside, 'web.json'), join(cwd, 'web.json'));
    const entry = resolve('packages/luqu/src/index.ts');
    await writeFile(
      join(cwd, 'luqu.config.ts'),
      `import { luqu, external } from ${JSON.stringify(entry)}; export default luqu.bind('site', external({url:'http://127.0.0.1:1'}), {source:{kind:'web',path:'web.json'}});`,
    );
    await expect(checkProjects({ cwd })).rejects.toThrow('without symbolic links');
    await expect(generateProjects({ cwd })).rejects.toThrow('without symbolic links');
    await expect(readFile(join(cwd, '.luqu/site/web.ts'))).rejects.toThrow();
    await rm(join(cwd, 'web.json'));
    await symlink(outside, join(cwd, 'linked'));
    await writeFile(
      join(cwd, 'luqu.config.ts'),
      `import { luqu, external } from ${JSON.stringify(entry)}; export default luqu.bind('site', external({url:'http://127.0.0.1:1'}), {source:{kind:'web',path:'linked/web.json'}});`,
    );
    await expect(checkProjects({ cwd })).rejects.toThrow('without symbolic links');
    await expect(generateProjects({ cwd })).rejects.toThrow('without symbolic links');
  } finally {
    await rm(cwd, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
