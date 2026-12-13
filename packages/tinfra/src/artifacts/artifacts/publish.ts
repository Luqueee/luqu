import { lstat, mkdtemp } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { Effect } from 'effect';
import { attempt, missing, realDirectory, run, write, type ArtifactInputs } from './manage';

function identity(path: string, staging: boolean) {
  return Effect.gen(function* () {
    const info = yield* attempt(() => lstat(path, { bigint: true }));
    if (process.platform === 'win32' && (info.dev === 0n || info.ino === 0n))
      return yield* Effect.fail(
        new Error(
          `Fresh artifact publication requires a Windows Node runtime and filesystem that report nonzero device and inode identities; ${staging ? 'staging was preserved; ' : ''}try a newer Node release on local NTFS`,
        ),
      );
    return info;
  });
}

function publish(plan: ArtifactInputs, directory: string) {
  return Effect.gen(function* () {
    const { retainEntryForPublication } = yield* attempt(
      () => import('@openclaw/fs-safe/advanced'),
    );
    const destination = resolve(directory);
    const parentPath = yield* realDirectory(dirname(destination));
    const parentInfo = yield* identity(parentPath, false);
    const existing = yield* attempt(() => lstat(destination)).pipe(
      Effect.catchIf(missing, () => Effect.succeed(undefined)),
    );
    if (existing !== undefined)
      return yield* Effect.fail(new Error(`Artifact destination already exists: ${destination}`));
    const parent = { path: parentPath, identity: { dev: parentInfo.dev, ino: parentInfo.ino } };
    const staging = yield* attempt(() => mkdtemp(join(parentPath, '.tinfra-stage-')));
    const sourceInfo = yield* identity(staging, true);
    yield* write(plan, staging);
    const result = yield* Effect.try({
      try: () =>
        retainEntryForPublication({
          source: {
            parent,
            basename: basename(staging),
            expected: { dev: sourceInfo.dev, ino: sourceInfo.ino, kind: 'directory' },
          },
          destination: { parent, basename: basename(destination) },
          assertBeforeMutation: () => {},
        }).publish(),
      catch: (cause) =>
        new Error('Fresh artifact publication unavailable or refused; staging was preserved', {
          cause,
        }),
    });
    if (
      result.transition !== 'committed' ||
      result.verification !== 'verified' ||
      result.resources !== 'closed' ||
      result.issues.length
    )
      return yield* Effect.fail(
        new Error(
          `Fresh artifact publication ${result.transition}; inspect destination and preserved staging before retrying`,
          { cause: result },
        ),
      );
    return yield* Effect.void;
  });
}

/** Publishes a complete artifact set only when the destination does not exist. */
export function writeNewArtifacts(plan: ArtifactInputs, directory: string): Promise<void> {
  return run(publish(plan, directory));
}
