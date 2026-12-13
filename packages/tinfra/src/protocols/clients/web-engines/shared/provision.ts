import { constants } from 'node:fs';
import { access, lstat, mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import { Data, Effect, Result } from 'effect';
import { attempt } from '../../web/driver';
import { installBrowser } from './installer';
import type { InstallerCommand } from './installer';

interface ChromiumInstall {
  readonly key: string;
  readonly executable: (root: string) => string;
  readonly install: (stage: string) => InstallerCommand;
}

class ChromiumProvisionError extends Data.TaggedError('ChromiumProvisionError')<{
  readonly message: string;
  readonly cause: unknown;
}> {}

function missing(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  );
}

export function isExecutable(file: string): Effect.Effect<boolean, unknown> {
  return attempt(async () => {
    try {
      await access(file, constants.X_OK);
      const info = await lstat(await realpath(file));
      return info.isFile() && info.size > 0;
    } catch (error) {
      if (missing(error) || (error instanceof Error && 'code' in error && error.code === 'EACCES'))
        return false;
      throw error;
    }
  });
}

function cacheHome(): string {
  const configured = process.env.XDG_CACHE_HOME;
  return configured && isAbsolute(configured) ? configured : join(homedir(), '.cache');
}

function cached(root: string, executable: ChromiumInstall['executable']) {
  return Effect.gen(function* () {
    const info = yield* attempt(() => lstat(root)).pipe(
      Effect.catch((error) => (missing(error) ? Effect.succeed(undefined) : Effect.fail(error))),
    );
    if (!info?.isDirectory()) return undefined;
    const file = executable(root);
    if (!(yield* isExecutable(file))) return undefined;
    const [directory, resolved] = yield* Effect.all([
      attempt(() => realpath(root)),
      attempt(() => realpath(file)),
    ]);
    const path = relative(directory, resolved);
    return path && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)
      ? resolved
      : undefined;
  });
}

function publish(stage: string, target: string, executable: ChromiumInstall['executable']) {
  return Effect.gen(function* () {
    const moved = yield* Effect.result(attempt(() => rename(stage, target)));
    // Another installer may have won the rename; never replace its completed revision.
    const winner = yield* cached(target, executable);
    if (winner !== undefined) return winner;
    return yield* Effect.fail(
      Result.isFailure(moved)
        ? moved.failure
        : new Error('Published browser cache has no executable'),
    );
  });
}

export function provisionChromium(options: ChromiumInstall): Effect.Effect<string, unknown> {
  const { key, executable } = options;
  const root = join(cacheHome(), 'tinfra', 'chromium');
  const target = join(root, key);
  return Effect.scoped(
    Effect.gen(function* () {
      const existing = yield* cached(target, executable);
      if (existing !== undefined) return existing;
      yield* attempt(() => mkdir(root, { recursive: true, mode: 0o700 }));
      const stage = yield* Effect.acquireRelease(
        attempt(() => mkdtemp(join(root, '.install-'))),
        (path) => Effect.orDie(attempt(() => rm(path, { recursive: true, force: true }))),
      );
      yield* installBrowser(options.install(stage), stage);
      if (!(yield* cached(stage, executable)))
        return yield* Effect.fail(
          new Error('Installer did not produce the expected Chromium executable'),
        );
      return yield* publish(stage, target, executable);
    }),
  ).pipe(
    Effect.timeout('120 seconds'),
    Effect.mapError(
      (cause) =>
        new ChromiumProvisionError({
          message: `Cannot provision Chromium (${key}); check network access and browser support for this platform`,
          cause,
        }),
    ),
  );
}
