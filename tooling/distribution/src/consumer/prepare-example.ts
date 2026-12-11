import { spawn } from 'node:child_process';
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { Effect, Exit } from 'effect';
import { distributionPackages, type DistributionPackage } from '../workspaces';

const attempt = <A>(operation: () => Promise<A>) =>
  Effect.uninterruptible(Effect.tryPromise({ try: operation, catch: (error) => error }));

function registryVersions(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).every(
      (version: unknown) =>
        typeof version === 'string' && /^[~^<>=*v0-9][0-9a-zA-Z.+*<>=~^|\s-]*$/.test(version),
    )
  );
}

function externalManifest(text: string, names: ReadonlySet<string>): string {
  const manifest: unknown = JSON.parse(text);
  if (typeof manifest !== 'object' || manifest === null)
    throw new Error('Invalid example manifest');
  for (const section of ['dependencies', 'devDependencies', 'overrides']) {
    const dependencies: unknown = Reflect.get(manifest, section);
    if (dependencies === undefined) continue;
    if (typeof dependencies !== 'object' || dependencies === null)
      throw new Error(`Invalid ${section}`);
    for (const name of names) Reflect.deleteProperty(dependencies, name);
    if (!registryVersions(dependencies))
      throw new Error('Example dependencies must use registry versions');
  }
  return JSON.stringify(manifest);
}

function registryArchive(entry: object): boolean {
  const resolved: unknown = Reflect.get(entry, 'resolved');
  const integrity: unknown = Reflect.get(entry, 'integrity');
  return (
    typeof resolved === 'string' &&
    resolved.startsWith('https://registry.npmjs.org/') &&
    typeof integrity === 'string'
  );
}

function validateExternalPackage(path: string, entry: unknown): void {
  if (typeof entry !== 'object' || entry === null || 'link' in entry)
    throw new Error('External lock contains a link');
  if (path && !registryArchive(entry))
    throw new Error('External lock must contain only registry packages');
  for (const section of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    const dependencies: unknown = Reflect.get(entry, section);
    if (dependencies !== undefined && !registryVersions(dependencies))
      throw new Error('External lock contains a non-registry dependency');
  }
}

function externalLock(text: string): void {
  const lock: unknown = JSON.parse(text);
  if (
    typeof lock !== 'object' ||
    lock === null ||
    !('packages' in lock) ||
    typeof lock.packages !== 'object' ||
    lock.packages === null
  )
    throw new Error('Invalid external lock');
  for (const [path, entry] of Object.entries(lock.packages)) validateExternalPackage(path, entry);
}

function runNpm(node: string, npm: string, stage: string) {
  return Effect.scoped(
    Effect.gen(function* () {
      const running = yield* Effect.acquireRelease(
        Effect.try(() => {
          const child = spawn(node, [npm, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
            cwd: stage,
            stdio: 'inherit',
          });
          let error: Error | undefined;
          const done = new Promise<number | Error>((finish) => {
            child.once('error', (cause) => {
              error = cause;
            });
            child.once('close', (code) =>
              finish(error ?? code ?? new Error('npm ci was terminated')),
            );
          });
          return { child, done };
        }),
        ({ child, done }) =>
          Effect.promise(async () => {
            if (child.exitCode === null && child.signalCode === null) child.kill();
            await done;
          }),
      );
      const result = yield* Effect.promise(() => running.done);
      if (result instanceof Error) yield* Effect.fail(result);
      if (result !== 0) yield* Effect.fail(new Error(`npm ci failed with exit code ${result}`));
    }),
  );
}

function installExample(root: string, node: string, npm: string, packages: DistributionPackage[]) {
  return Effect.gen(function* () {
    const example = resolve(root, 'examples/react-router-ssr');
    const modules = join(example, 'node_modules');
    const stage = yield* attempt(() => mkdtemp(join(modules, '.prepare-')));
    const manifest = yield* attempt(() => readFile(join(example, 'package.json'), 'utf8'));
    const lock = yield* attempt(() =>
      readFile(join(example, 'external/package-lock.json'), 'utf8'),
    );
    yield* Effect.try({ try: () => externalLock(lock), catch: (error) => error });
    const names = new Set(packages.map(({ name }) => name));
    yield* attempt(() => writeFile(join(stage, 'package.json'), externalManifest(manifest, names)));
    yield* attempt(() => writeFile(join(stage, 'package-lock.json'), lock));
    yield* runNpm(node, npm, stage);
    for (const entry of yield* attempt(() => readdir(join(stage, 'node_modules'))))
      yield* attempt(() =>
        cp(join(stage, 'node_modules', entry), join(modules, entry), {
          recursive: true,
          force: false,
          errorOnExist: true,
          verbatimSymlinks: true,
        }),
      );
    for (const item of packages) {
      const link = join(modules, item.name);
      yield* attempt(() => mkdir(dirname(link), { recursive: true }));
      yield* attempt(() => symlink(resolve(root, item.path), link, 'junction'));
    }
    yield* attempt(() => rm(stage, { recursive: true }));
  });
}

export function prepareExample(root: string, node: string, npm: string) {
  return Effect.scoped(
    Effect.gen(function* () {
      if (!isAbsolute(node) || !isAbsolute(npm))
        yield* Effect.fail(new Error('Node and npm CLI paths must be absolute'));
      root = yield* attempt(() => realpath(root));
      const example = resolve(root, 'examples/react-router-ssr');
      const modules = join(example, 'node_modules');
      if (
        !(yield* attempt(() => lstat(example))).isDirectory() ||
        (yield* attempt(() => realpath(example))) !== example
      )
        yield* Effect.fail(new Error('Unsafe example directory'));
      const packages = distributionPackages(root);
      yield* Effect.acquireRelease(
        attempt(async () => {
          await mkdir(modules);
          return lstat(modules);
        }),
        (created, exit) =>
          Exit.isFailure(exit)
            ? Effect.orDie(
                attempt(async () => {
                  const current = await lstat(modules);
                  if (
                    created.ino !== 0 &&
                    current.isDirectory() &&
                    current.dev === created.dev &&
                    current.ino === created.ino
                  )
                    await rm(modules, { recursive: true });
                }),
              )
            : Effect.void,
      );
      yield* installExample(root, node, npm, packages);
    }),
  );
}

if (import.meta.main) {
  const root = resolve(import.meta.dirname, '../../../..');
  const [node, npm] = process.argv.slice(2);
  if (!node || !npm)
    throw new Error('Usage: bun prepare-example.ts <absolute-node-path> <absolute-npm-cli-path>');
  const interrupted = Effect.callback<never, Error>((resume) => {
    const stop = () => resume(Effect.fail(new Error('Installation interrupted')));
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    return Effect.sync(() => {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
    });
  });
  await Effect.runPromise(Effect.raceFirst(prepareExample(root, node, npm), interrupted));
}
