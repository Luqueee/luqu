import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { log } from './log';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { compose, renderInfra } from '@luqu/compose';
import { startVitest } from 'vitest/node';
import { projects } from './load';
import { prepareBinding } from './prepare';
import type { Bindings, Host, Luqu } from '../environment';

/** Options shared by every command: the same defaults as running `luqu` in a shell. */
export interface CommandOptions {
  /** Project directory holding `luqu.config.ts`; defaults to the working directory. */
  readonly cwd?: string;
  /** Process only this configured project; defaults to all of them in config order. */
  readonly project?: string;
  /** Test runner for a `luqu` project (`luqu test`): `vitest` (default) or `node:test`. */
  readonly runner?: 'vitest' | 'node:test';
  /** Test files or name filters to run (`luqu test <file>...`); defaults to every test file. */
  readonly files?: readonly string[];
  /** Host only these bindings and what they depend on (`luqu test --only=a,b`); defaults to every resource. */
  readonly only?: readonly string[];
  readonly signal?: AbortSignal;
}

export interface GeneratedProject {
  readonly project: string;
  /** Project-relative paths written or confirmed up to date. */
  readonly files: readonly string[];
}

export interface CheckedProject {
  readonly project: string;
  /** Project-relative paths that are missing or differ from a fresh generation. */
  readonly stale: readonly string[];
}

async function context(options: CommandOptions) {
  const cwd = await realpath(options.cwd ?? process.cwd());
  const { registry, luqu } = await projects(cwd, options.project);
  return { cwd, registry, luqu, signal: options.signal ?? new AbortController().signal };
}

/** Discovers source-backed bindings and writes their generated contracts. */
export async function generateProjects(
  options: CommandOptions = {},
): Promise<readonly GeneratedProject[]> {
  const { cwd, registry, signal, luqu } = await context(options);
  const generated: GeneratedProject[] = [];
  for (const [name, binding] of Object.entries(luqu.sources())) {
    if (options.project !== undefined && options.project !== name) continue;
    signal.throwIfAborted();
    const files = await prepareBinding({ cwd, name, ...binding, registry, signal, write: true });
    generated.push({ project: name, files });
  }
  return generated;
}

/** Compares generated files with a fresh generation without writing anything (`luqu generate --check`). */
export async function checkProjects(
  options: CommandOptions = {},
): Promise<readonly CheckedProject[]> {
  const { cwd, registry, signal, luqu } = await context(options);
  const checked: CheckedProject[] = [];
  for (const [name, binding] of Object.entries(luqu.sources())) {
    if (options.project !== undefined && options.project !== name) continue;
    signal.throwIfAborted();
    const stale = await prepareBinding({ cwd, name, ...binding, registry, signal, write: false });
    checked.push({ project: name, stale });
  }
  return checked;
}

/** Runs `node --test` in `cwd`; each file reads the outputs of the resources from `LUQU_OUTPUTS`. */
function runNodeTest(
  cwd: string,
  files: readonly string[],
  outputs: unknown,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ['--test', ...files], {
      cwd,
      signal,
      stdio: 'inherit',
      env: { ...process.env, LUQU_OUTPUTS: JSON.stringify(outputs) },
    });
    child.once('error', fail);
    child.once('close', (code) =>
      code === 0 ? done() : fail(new Error(`node --test failed with exit code ${code}`)),
    );
  });
}

/**
 * Lists the databases that isolated bindings kept after failed tests and, in an interactive
 * terminal, waits for Enter, so the developer can connect before the session is released.
 */
export async function waitForKept(host: Pick<Host, 'kept'>, signal: AbortSignal): Promise<void> {
  const kept = await host.kept().catch(() => []);
  if (kept.length === 0) return;
  log.warn(`Kept after failed tests:\n${kept.map((url) => `  ${url}`).join('\n')}`);
  if (!process.stdin.isTTY || !process.stdout.isTTY) return;
  const lines = createInterface({ input: process.stdin, output: process.stderr });
  await lines
    .question('Press Enter to remove them and finish... ', { signal })
    .catch(() => {})
    .finally(() => lines.close());
}

/**
 * Runs the tests of a `luqu` project: acquires every resource once, in this process, and hands
 * their outputs to the test processes, which attach with `Luqu.test`.
 */
async function runLuqu(
  luqu: Luqu<Bindings>,
  options: {
    readonly cwd: string;
    readonly runner: string;
    readonly files: readonly string[];
    readonly only: readonly string[] | undefined;
    readonly signal: AbortSignal;
  },
): Promise<void> {
  log.start('Starting resources');
  const host = await luqu.host(options.only, { signal: options.signal });
  log.success(`Ready: ${Object.keys(host.outputs).join(', ') || 'no resources'}`);
  try {
    if (options.runner === 'node:test')
      return await runNodeTest(options.cwd, options.files, host.outputs, options.signal);
    await startVitest([...options.files], {
      root: options.cwd,
      run: true,
      config: false,
      provide: { luquOutputs: host.outputs },
    });
  } finally {
    await waitForKept(host, options.signal);
    await host.close();
  }
}

/** Acquires the project's resources and runs its tests. */
export async function testProjects(options: CommandOptions = {}): Promise<void> {
  const { cwd, luqu, signal } = await context(options);
  return runLuqu(luqu, {
    cwd,
    runner: options.runner ?? 'vitest',
    files: options.files ?? [],
    only: options.only,
    signal,
  });
}

/**
 * Reads the schema of a database binding of a `luqu` project and writes `.luqu/<name>/schema.ts`
 * (`luqu introspect <name>`); with `check` it only compares.
 */
export async function introspectProject(
  options: CommandOptions & { readonly name: string; readonly check: boolean },
): Promise<void> {
  const { cwd, luqu, signal } = await context(options);
  const { path, stale } = await luqu.introspect(options.name, {
    dir: resolve(cwd, '.luqu'),
    check: options.check,
    cwd,
    signal,
  });
  if (stale) throw new Error(`${path} is out of date. Run luqu introspect ${options.name}.`);
  log.success(`${options.check ? 'Up to date' : 'Wrote'} ${path}`);
}

/**
 * Reads Compose files without starting anything and writes the typed outline of their services to
 * `.luqu/<name>/infra.ts` (`luqu compose <name> <file>...`); with `check` it only compares.
 */
export async function composeInfra(options: {
  readonly cwd?: string;
  readonly name: string;
  readonly files: readonly string[];
  readonly check: boolean;
}): Promise<void> {
  const cwd = options.cwd ?? process.cwd();
  const path = resolve(cwd, '.luqu', options.name, 'infra.ts');
  const text = renderInfra(compose(options.files, { cwd }).topology);
  if (options.check) {
    const current = await readFile(path, 'utf8').catch(() => undefined);
    if (current !== text)
      throw new Error(`${path} is out of date. Run luqu compose ${options.name} <file>.`);
    log.success(`Up to date ${path}`);
    return;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
  log.success(`Wrote ${path}`);
}
