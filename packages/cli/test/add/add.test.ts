import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { addProject } from '../../src/add';

const roots: string[] = [];
afterAll(() => Promise.all(roots.map((dir) => rm(dir, { recursive: true, force: true }))));

/** A workspace with one project folder holding `files`; returns the workspace and the folder name. */
async function workspace(files: Record<string, string>, folder = 'billing') {
  const cwd = await mkdtemp(join(tmpdir(), 'tinfra-add-'));
  roots.push(cwd);
  for (const [name, text] of Object.entries(files)) {
    const path = join(cwd, folder, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  }
  return { cwd, folder, config: join(cwd, 'tinfra.config.ts') };
}

const never = async (question: string): Promise<string> => {
  throw new Error(`unexpected question: ${question}`);
};
const answers = (...texts: string[]) => {
  const questions: string[] = [];
  return {
    questions,
    ask: async (question: string) => (questions.push(question), texts.shift() ?? ''),
  };
};
const docker = (expose: string) => `FROM node:22\nEXPOSE ${expose}\nCMD ["node", "a.js"]\n`;
const start = { name: 'billing', scripts: { start: 'node server.js' } };
const pkg = (extra: object = {}) => JSON.stringify({ ...start, ...extra });

describe('a service with a Dockerfile', () => {
  it('is declared as a container built from it, with the port the Dockerfile exposes', async () => {
    const { cwd, folder, config } = await workspace({ Dockerfile: docker('8080') });
    const result = await addProject({ cwd, path: folder, yes: true, ask: never });
    expect(result).toMatchObject({ name: 'billing', chosen: 'container', wrote: true });
    const text = await readFile(config, 'utf8');
    expect(text).toContain('container(');
    expect(text).toContain('port: 8080');
    expect(text).not.toContain('Dockerfile.');
  });

  it('wins over the package scripts, which are shown as the other way, and --run=local picks them', async () => {
    const files = {
      Dockerfile: docker('3000'),
      'package.json': pkg(),
      '.env.example': 'PORT=3000\n',
    };
    const first = await workspace(files);
    const container = await addProject({
      cwd: first.cwd,
      path: first.folder,
      yes: true,
      ask: never,
    });
    expect(container.chosen).toBe('container');
    expect(container.alternatives).toContain('npm run start');
    const second = await workspace(files);
    const local = await addProject({
      cwd: second.cwd,
      path: second.folder,
      yes: true,
      run: 'local',
      ask: never,
    });
    expect(local.chosen).toBe('process');
    expect(await readFile(second.config, 'utf8')).toContain("command: ['npm', 'run', 'start']");
  });

  it('asks which of several Dockerfiles, and with --yes refuses to choose by name', async () => {
    const files = {
      'Dockerfile.dev': docker('1'),
      'Dockerfile.prod': docker('2'),
    };
    const picked = await workspace(files);
    const { ask, questions } = answers('2', '');
    const result = await addProject({ cwd: picked.cwd, path: picked.folder, ask });
    expect(result.wrote).toBe(true);
    expect(questions[0]).toContain('Dockerfile.dev');
    expect(await readFile(picked.config, 'utf8')).toContain("dockerfile: 'Dockerfile.prod'");
    const refused = await workspace(files);
    await expect(
      addProject({ cwd: refused.cwd, path: refused.folder, yes: true, ask: never }),
    ).rejects.toThrow('Several Dockerfiles');
  });

  it('keeps a port that is only a guess out of the file: two candidates and --yes write nothing', async () => {
    const { cwd, folder, config } = await workspace({ Dockerfile: docker('80 8080') });
    const result = await addProject({ cwd, path: folder, yes: true, ask: never });
    expect(result.wrote).toBe(false);
    await expect(readFile(config, 'utf8')).rejects.toThrow();
  });
});

describe('what is not a runnable service', () => {
  it('changes no file for a library or for a folder it recognizes nothing in', async () => {
    const lib = await workspace({
      'package.json': JSON.stringify({ name: 'lib', main: 'index.js' }),
      'index.js': '',
    });
    expect(
      await addProject({ cwd: lib.cwd, path: lib.folder, yes: true, ask: never }),
    ).toMatchObject({ chosen: 'none', wrote: false });
    const empty = await workspace({ 'notes.txt': 'hello' });
    expect(
      await addProject({ cwd: empty.cwd, path: empty.folder, yes: true, ask: never }),
    ).toMatchObject({ chosen: 'none', wrote: false });
    await expect(readFile(lib.config, 'utf8')).rejects.toThrow();
    await expect(readFile(empty.config, 'utf8')).rejects.toThrow();
  });
});

describe('the port of a local process', () => {
  it("is Tinfra's port when one setting is the evidence and the developer agrees", async () => {
    const { cwd, folder, config } = await workspace({
      'package.json': pkg(),
      '.env.example': 'PORT=3000\n',
    });
    const { ask, questions } = answers('y', '');
    expect(await addProject({ cwd, path: folder, ask })).toMatchObject({
      chosen: 'process',
      wrote: true,
    });
    expect(questions[0]).toContain('PORT');
    const text = await readFile(config, 'utf8');
    expect(text).toContain("PORT: '{port}'");
    expect(text).toContain("type: 'tcp'");
  });

  it('is not chosen among several, and without evidence it is only started: --yes does not write it', async () => {
    const { cwd, folder } = await workspace({
      'package.json': pkg(),
      '.env.example': 'PORT=1\nBASE_PORT=2\n',
    });
    const result = await addProject({ cwd, path: folder, yes: true, ask: never });
    expect(result).toMatchObject({ chosen: 'process', wrote: false });
  });

  it('is declared as started when the developer asks for it, with no port given', async () => {
    const { cwd, folder, config } = await workspace({
      'package.json': pkg(),
      '.env.example': 'PORT=1\nBASE_PORT=2\n',
    });
    expect((await addProject({ cwd, path: folder, ask: answers('').ask })).wrote).toBe(true);
    expect(await readFile(config, 'utf8')).toContain("ready: { type: 'started' }");
  });

  it('lets the developer select one of several settings without guessing by name', async () => {
    const { cwd, folder, config } = await workspace({
      'package.json': pkg(),
      '.env.example': 'PORT=5432\nBASE_PORT=8080\n',
    });
    const { ask, questions } = answers('1', 'y');
    expect((await addProject({ cwd, path: folder, ask })).wrote).toBe(true);
    expect(questions[0]).toContain('[1] BASE_PORT=8080 (.env.example)');
    expect(questions[0]).toContain('[2] PORT=5432 (.env.example)');
    const text = await readFile(config, 'utf8');
    expect(text).toContain("BASE_PORT: '{port}'");
    expect(text).toContain("type: 'tcp'");
  });
});

describe('the environment template', () => {
  const serviceFiles = {
    'package.json': pkg(),
    'server.js':
      'const port = process.env.PORT ?? 3000;\nconst greeting = process.env.GREETING;\nconst token = process.env.API_TOKEN;\n',
  };

  it('creates blank entries beside the config, not inside the inspected project', async () => {
    const { cwd, folder } = await workspace(
      {
        ...serviceFiles,
        'server.js': serviceFiles['server.js'].replace(' ?? 3000', ''),
        '.env.example': 'PORT=3000\n',
      },
      'services/billing',
    );
    expect((await addProject({ cwd, path: folder, yes: true, ask: never })).wrote).toBe(true);
    expect(await readFile(join(cwd, '.env.example'), 'utf8')).toBe('API_TOKEN=\nGREETING=\n');
    expect(await readFile(join(cwd, folder, '.env.example'), 'utf8')).toBe('PORT=3000\n');
    await expect(readFile(join(cwd, '.env'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('does not make a template when the invocation directory already has .env', async () => {
    const { cwd, folder } = await workspace(serviceFiles);
    const actual = join(cwd, '.env');
    await writeFile(actual, 'GREETING=local\n');
    await addProject({ cwd, path: folder, yes: true, ask: never });
    expect(await readFile(actual, 'utf8')).toBe('GREETING=local\n');
    await expect(readFile(join(cwd, '.env.example'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('asks before appending, and preserves existing values and the original line endings', async () => {
    const { cwd, folder } = await workspace(serviceFiles);
    const template = join(cwd, '.env.example');
    const before = '# Keep this comment\r\nexport GREETING = "Hello world"';
    await writeFile(template, before);
    const { ask, questions } = answers('y', 'y', 'y');
    await addProject({ cwd, path: folder, ask });
    expect(questions[1]).toContain('Add API_TOKEN to the existing .env.example?');
    expect(await readFile(template, 'utf8')).toBe(`${before}\r\nAPI_TOKEN=\r\n`);
  });

  it('keeps an existing template unchanged on refusal and with --yes', async () => {
    const { cwd, folder } = await workspace(serviceFiles);
    const template = join(cwd, '.env.example');
    await writeFile(template, 'GREETING=hello\n');
    await addProject({ cwd, path: folder, ask: answers('y', 'n', 'y').ask });
    await addProject({ cwd, path: folder, yes: true, ask: never });
    expect(await readFile(template, 'utf8')).toBe('GREETING=hello\n');
  });

  it('writes neither file if the final write is declined', async () => {
    const { cwd, folder, config } = await workspace(serviceFiles);
    expect((await addProject({ cwd, path: folder, ask: answers('y', 'n').ask })).wrote).toBe(false);
    await expect(readFile(config)).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(readFile(join(cwd, '.env.example'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('leaves the template alone if it changes after the user approved the append', async () => {
    const { cwd, folder } = await workspace(serviceFiles);
    const template = join(cwd, '.env.example');
    await writeFile(template, 'GREETING=hello\n');
    await expect(
      addProject({
        cwd,
        path: folder,
        ask: async (question) => {
          if (question.startsWith('Write these files?'))
            await writeFile(template, 'GREETING=edited\n');
          return 'y';
        },
      }),
    ).rejects.toThrow('.env.example changed');
    expect(await readFile(template, 'utf8')).toBe('GREETING=edited\n');
  });

  it('does not create a template when the binding can only be printed', async () => {
    const { cwd, folder, config } = await workspace(serviceFiles);
    await writeFile(config, 'export default makeIt();\n');
    expect((await addProject({ cwd, path: folder, yes: true, ask: never })).wrote).toBe(false);
    await expect(readFile(join(cwd, '.env.example'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('an existing tinfra.config.ts', () => {
  it('gains the binding in its chain and keeps the rest', async () => {
    const { cwd, folder, config } = await workspace({ Dockerfile: docker('80') });
    await writeFile(
      config,
      "import { tinfra } from 'tinfra';\n\n// mine\nexport default tinfra.bind('db', x);\n",
    );
    await addProject({ cwd, path: folder, yes: true, ask: never });
    const text = await readFile(config, 'utf8');
    expect(text).toContain('// mine');
    expect(text).toContain(".bind('db', x)");
    expect(text).toContain("'billing'");
  });

  it('never replaces a binding that has the name: the new one gets another', async () => {
    const { cwd, folder, config } = await workspace({ Dockerfile: docker('80') });
    await writeFile(
      config,
      "import { tinfra } from 'tinfra';\nexport default tinfra.bind('billing', x);\n",
    );
    const result = await addProject({ cwd, path: folder, yes: true, ask: never });
    expect(result.name).toBe('billing-2');
    expect(await readFile(config, 'utf8')).toContain(".bind('billing', x)");
  });

  it('is left alone, and the binding is printed, when it is not a chain', async () => {
    const { cwd, folder, config } = await workspace({ Dockerfile: docker('80') });
    await writeFile(config, 'export default makeIt();\n');
    expect((await addProject({ cwd, path: folder, yes: true, ask: never })).wrote).toBe(false);
    expect(await readFile(config, 'utf8')).toBe('export default makeIt();\n');
  });
});
