import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { KitError } from '../../src/errors';
import { plan, ref, secret } from '../../src/manifest';
import type { Manifest } from '../../src/manifest';
import { write } from '../../src/render';
import { project } from '../inspect/files/project';

const health = { type: 'http', path: '/health' } as const;

const manifest = (): Manifest =>
  plan()
    .service('billing', {
      cwd: 'services/billing',
      command: ['./target/release/server', '--name', 'it\'s "quoted"\n${x} `tick`'],
      env: {
        BASE_PORT: '{port}',
        MONGO_HOST: ref('mongo', 'host'),
        ADMIN_API_TOKEN: secret('ADMIN_API_TOKEN'),
      },
      ready: health,
    })
    .container('mongo', {
      image: 'mongo:7',
      port: 27017,
      expose: { url: 'mongodb://{host}:{port}/db' },
    })
    .database('db-main', { engine: 'postgres', database: 'shop', isolate: 'test' });

async function config(text?: string) {
  const dir = await project(text === undefined ? {} : { 'luqu.config.ts': text });
  return { dir, file: join(dir, 'luqu.config.ts') };
}

describe('write: a new file', () => {
  it('renders every binding after what it needs, with escaped strings and no secret value', async () => {
    const { file } = await config();
    process.env.ADMIN_API_TOKEN = 'hunter2';
    try {
      expect(await write(manifest(), file)).toEqual({
        status: 'created',
        file,
        added: ['db-main', 'mongo', 'billing'],
        skipped: [],
      });
    } finally {
      delete process.env.ADMIN_API_TOKEN;
    }
    const text = await readFile(file, 'utf8');
    expect(text).not.toContain('hunter2');
    expect(text).toContain("ADMIN_API_TOKEN: required('ADMIN_API_TOKEN')");
    expect(text).toContain("MONGO_HOST: ref(mongo, 'host')");
    expect(text).toContain("'it\\'s \"quoted\"\\u000a${x} `tick`'");
    expect(text).toContain("cwd: fileURLToPath(new URL('./services/billing', import.meta.url))");
    expect(text).toContain(
      'expose: {\n        url: ({ host, port }) => `mongodb://${host}:${port}/db`,',
    );
    expect(text).toContain("{ isolate: 'test' }");
    expect(text.indexOf("'db-main'")).toBeLessThan(text.indexOf("'mongo'"));
    expect(text.indexOf("'mongo'")).toBeLessThan(text.indexOf("'billing'"));
    expect(text).toMatch(
      /^import \{ fileURLToPath \} from 'node:url';\nimport \{ docker, postgres \} from '@luqu\/containers';\nimport \{ container, luqu, ref, service \} from 'luqu';/,
    );
  });

  it('gives the same file for the same manifest, whatever the order it was declared in', async () => {
    const first = await config();
    const second = await config();
    const reversed: Manifest = { version: 1, bindings: manifest().bindings.toReversed() };
    await write(manifest(), first.file);
    await write(reversed, second.file);
    expect(await readFile(second.file, 'utf8')).toBe(await readFile(first.file, 'utf8'));
  });

  it('refuses an invalid manifest, naming every problem, and writes nothing', async () => {
    const { dir, file } = await config();
    const error = await write(plan().service('Bad', { command: [], ready: health }), file).catch(
      (cause: unknown) => cause,
    );
    expect(error).toBeInstanceOf(KitError);
    expect(error instanceof KitError && error.code).toBe('invalid-manifest');
    expect(error instanceof Error && error.message).toContain('bad-name');
    expect(error instanceof Error && error.message).toContain('empty-command');
    expect(await readdir(dir)).toEqual([]);
  });

  it('refuses a manifest version it does not know', async () => {
    const { file } = await config();
    const future = { ...manifest(), version: 2 };
    await expect(Reflect.apply(write, undefined, [future, file])).rejects.toMatchObject({
      code: 'unsupported-version',
    });
  });
});

describe('write: an existing file', () => {
  const existing = `import { docker } from '@luqu/containers';
import { container, luqu } from 'luqu';

// my own config
const lq = luqu
  .use(docker())
  .bind('mongo', container({ image: 'mongo:6', port: 27017 })); // keep me

export default lq;
`;

  it('adds only the bindings the chain does not have, keeping the rest as it was', async () => {
    const { file } = await config(existing);
    const result = await write(manifest(), file);
    expect(result).toEqual({
      status: 'updated',
      file,
      added: ['db-main', 'billing'],
      skipped: ['mongo'],
    });
    const text = await readFile(file, 'utf8');
    expect(text).toContain(
      "// my own config\nconst lq = luqu\n  .use(docker())\n  .bind('mongo', container({ image: 'mongo:6', port: 27017 }))",
    );
    expect(text).toContain("image: 'mongo:6'");
    expect(text.match(/\.use\(docker\(\)\)/g)).toHaveLength(1);
    expect(text.match(/'mongo'/g)).toHaveLength(1);
    expect(text).toContain(
      'import { docker, postgres }'.replace('docker, ', '') === ''
        ? ''
        : "import { postgres } from '@luqu/containers';",
    );
    expect(text).toContain("import { ref, service } from 'luqu';");
    expect(text).toContain('const required = ');
    expect(text.endsWith('export default lq;\n')).toBe(true);
  });

  it('is unchanged when everything is already bound', async () => {
    const { file } = await config(existing);
    const only = plan().container('mongo', { image: 'mongo:7' });
    expect((await write(only, file)).status).toBe('unchanged');
    expect(await readFile(file, 'utf8')).toBe(existing);
  });

  it('does not touch a file whose shape it cannot extend and prints what to add', async () => {
    const odd = "import { luqu } from 'luqu';\nexport default makeConfig(luqu);\n";
    const { dir, file } = await config(odd);
    const result = await write(manifest(), file);
    expect(result.status).toBe('printed');
    expect(result.text).toContain("'billing'");
    expect(await readFile(file, 'utf8')).toBe(odd);
    expect(await readdir(dir)).toEqual(['luqu.config.ts']);
  });

  it('refuses when the file is not what the caller read, and leaves it and the directory alone', async () => {
    const { dir, file } = await config(existing);
    await writeFile(file, `${existing}// edited meanwhile\n`);
    await expect(write(manifest(), file, { read: existing })).rejects.toMatchObject({
      code: 'file-changed',
    });
    expect(await readFile(file, 'utf8')).toBe(`${existing}// edited meanwhile\n`);
    expect(await readdir(dir)).toEqual(['luqu.config.ts']);
    const created = await config();
    await expect(write(manifest(), created.file, { read: 'something' })).rejects.toMatchObject({
      code: 'file-changed',
    });
  });

  it('writes when the file is what the caller read, and leaves no temporary file', async () => {
    const { dir, file } = await config(existing);
    expect((await write(manifest(), file, { read: existing })).status).toBe('updated');
    expect(await readdir(dir)).toEqual(['luqu.config.ts']);
  });
});
