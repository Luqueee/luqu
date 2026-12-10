import { lstat, realpath } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { Effect } from 'effect';
import type { ArtifactInputs } from './manage';
import {
  attempt,
  ensureOwned,
  manifestName,
  missing,
  prepare,
  prior,
  run,
  safePath,
} from './manage';

function validateMissingRoot(directory: string) {
  return Effect.gen(function* () {
    let current = resolve(directory);
    while (true) {
      const info = yield* attempt(() => lstat(current)).pipe(
        Effect.catchIf(missing, () => Effect.succeed(undefined)),
      );
      if (info !== undefined) {
        const canonical = yield* attempt(() => realpath(current));
        if (canonical !== current || !info.isDirectory())
          yield* Effect.fail(
            new Error(`Output root must be a real directory without symlinks: ${directory}`),
          );
        return;
      }
      const parent = dirname(current);
      if (parent === current)
        yield* Effect.fail(new Error(`Output root has no existing parent: ${directory}`));
      current = parent;
    }
  });
}

function preflightArtifacts(plan: ArtifactInputs, directory: string, validateOwnership: boolean) {
  return Effect.gen(function* () {
    const expected = yield* Effect.try({ try: () => prepare(plan), catch: (error) => error });
    const absolute = resolve(directory);
    const root = yield* attempt(() => realpath(absolute)).pipe(
      Effect.catchIf(missing, () => Effect.succeed(undefined)),
    );
    if (root === undefined) {
      yield* validateMissingRoot(absolute);
      return [...Object.keys(expected.files), manifestName].toSorted();
    }
    if (root !== absolute || !(yield* attempt(() => lstat(root))).isDirectory())
      return yield* Effect.fail(
        new Error(`Output root must be a real directory without symlinks: ${directory}`),
      );
    const old = yield* prior(root, plan.generator);
    const files = new Set([...Object.keys(expected.files), ...Object.keys(old?.files ?? {})]);
    const names = new Set([...files, manifestName]);
    if (validateOwnership) yield* ensureOwned(root, files, old);
    for (const name of names) yield* safePath(root, name, false);
    return [...names].toSorted();
  });
}

/** Plans artifact paths without creating files; ownership validation is on by default. */
export function planArtifacts(
  plan: ArtifactInputs,
  directory: string,
  options: { readonly validateOwnership?: boolean } = {},
): Promise<readonly string[]> {
  return run(preflightArtifacts(plan, directory, options.validateOwnership ?? true));
}
