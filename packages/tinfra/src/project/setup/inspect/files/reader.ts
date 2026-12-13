import type { Dirent } from 'node:fs';
import { open, readdir, realpath, stat } from 'node:fs/promises';
import { Effect } from 'effect';
import { join, sep } from 'node:path';

const skippedDirectories = new Set([
  'node_modules',
  '.git',
  'target',
  'vendor',
  'dist',
  'build',
  '.venv',
  '__pycache__',
  '.next',
  'playwright-report',
  'test-results',
  'coverage',
  '.cache',
]);

/** How much of a project is read. */
export interface ProjectLimits {
  /** Files listed before the rest is left out. */
  readonly maxFiles: number;
  /** Directory levels below the root that are entered. */
  readonly maxDepth: number;
  /** Bytes read from one file; the rest of a larger file is not read. */
  readonly maxBytes: number;
}

export const defaultLimits: ProjectLimits = { maxFiles: 2000, maxDepth: 4, maxBytes: 256 * 1024 };

/** The files of a project, reachable only from its root and only as far as its limits allow. */
export interface ProjectFiles {
  /** Paths relative to the root with `/` separators, sorted. */
  readonly paths: readonly string[];
  /** What was left out or cut, and why; complete once the reads are done. */
  skipped(): readonly string[];
  /** The text of a listed path (cut at `maxBytes`), or undefined for any other path. */
  read(path: string): Promise<string | undefined>;
  /** Read one installed package manifest without listing dependency directories. */
  readInstalledManifest(packageName: string): Promise<string | undefined>;
}

interface Walk {
  readonly root: string;
  readonly real: string;
  readonly limits: ProjectLimits;
  readonly paths: string[];
  readonly skipped: Set<string>;
}

function inside(root: string, target: string): boolean {
  return target === root || target.startsWith(root + sep);
}

const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => cause });

const orUndefined = <A>(effect: Effect.Effect<A, unknown>) =>
  effect.pipe(Effect.catch(() => Effect.succeed(undefined)));

const visitLink = (walk: Walk, path: string) =>
  Effect.gen(function* () {
    const target = yield* orUndefined(attempt(() => realpath(join(walk.root, path))));
    if (target === undefined || !inside(walk.real, target)) {
      walk.skipped.add(`link leaves the project: ${path}`);
      return;
    }
    if ((yield* attempt(() => stat(target))).isFile()) walk.paths.push(path);
  });

/** Lists a file or a link; returns the path when the entry is a directory to enter next. */
const visitEntry = (walk: Walk, path: string, entry: Dirent) =>
  Effect.gen(function* () {
    if (entry.isSymbolicLink()) {
      yield* visitLink(walk, path);
      return undefined;
    }
    if (entry.isFile()) {
      walk.paths.push(path);
      return undefined;
    }
    if (!entry.isDirectory()) return undefined;
    if (skippedDirectories.has(entry.name)) {
      walk.skipped.add(`excluded directory: ${path}`);
      return undefined;
    }
    return path;
  });

/** Lists one directory; returns the directories to enter next, or undefined when the file limit is hit. */
const list = (walk: Walk, directory: string, depth: number) =>
  Effect.gen(function* () {
    const entries = yield* attempt(() =>
      readdir(join(walk.root, directory), { withFileTypes: true }),
    );
    const children: string[] = [];
    for (const entry of entries.toSorted((a, b) => a.name.localeCompare(b.name))) {
      if (walk.paths.length >= walk.limits.maxFiles) {
        walk.skipped.add(`more than ${walk.limits.maxFiles} files: the rest is not listed`);
        return undefined;
      }
      const path = directory === '' ? entry.name : `${directory}/${entry.name}`;
      const child = yield* visitEntry(walk, path, entry);
      if (child === undefined) continue;
      if (depth < walk.limits.maxDepth) children.push(child);
      else walk.skipped.add(`deeper than ${walk.limits.maxDepth} levels: ${child}`);
    }
    return children;
  });

/**
 * Level by level, so the files at the top of the project (its manifests) are listed before a big
 * subtree can use up the file limit.
 */
const visit = (walk: Walk) =>
  Effect.gen(function* () {
    let level = [''];
    for (let depth = 0; level.length > 0; depth += 1) {
      const next: string[] = [];
      for (const directory of level) {
        const children = yield* list(walk, directory, depth);
        if (children === undefined) return;
        next.push(...children);
      }
      level = next;
    }
  });

/** Reads the start of a listed file; the handle is closed whatever happens. */
const readBounded = (walk: Walk, path: string, complete = false) =>
  Effect.scoped(
    Effect.gen(function* () {
      const real = yield* orUndefined(attempt(() => realpath(join(walk.root, path))));
      if (real === undefined) return undefined;
      if (!inside(walk.real, real)) {
        walk.skipped.add(`link leaves the project: ${path}`);
        return undefined;
      }
      if (complete) {
        const target = yield* orUndefined(attempt(() => stat(real)));
        if (!target?.isFile()) return undefined;
      }
      const handle = yield* Effect.acquireRelease(
        attempt(() => open(real, 'r')),
        (opened) => attempt(() => opened.close()).pipe(Effect.catch(() => Effect.void)),
      );
      const info = yield* attempt(() => handle.stat());
      if (!info.isFile()) return undefined;
      const length = Math.min(info.size, walk.limits.maxBytes);
      if (info.size > length) {
        walk.skipped.add(`read only the first ${length} bytes: ${path}`);
        if (complete) return undefined;
      }
      const buffer = Buffer.alloc(length);
      yield* attempt(() => handle.read(buffer, 0, length, 0));
      return buffer.toString('utf8');
    }),
  );

/**
 * Lists a project without running anything in it: no link that leaves the root is followed, big
 * trees and big files are cut. Dependency directories are not listed, but individual installed
 * package manifests can be read explicitly under the same root, depth, file and byte limits.
 *
 * @param root - The project directory; it must exist.
 * @param limits - Overrides of {@link defaultLimits}.
 */
export async function openProject(
  root: string,
  limits: Partial<ProjectLimits> = {},
): Promise<ProjectFiles> {
  const walk: Walk = {
    root,
    real: await realpath(root),
    limits: { ...defaultLimits, ...limits },
    paths: [],
    skipped: new Set(),
  };
  await Effect.runPromise(visit(walk));
  const listed = new Set(walk.paths);
  const requested = new Set<string>();
  return {
    paths: walk.paths.toSorted(),
    skipped: () => [...walk.skipped].toSorted(),
    read: async (path) =>
      listed.has(path) ? Effect.runPromise(readBounded(walk, path)) : undefined,
    readInstalledManifest: async (name) => {
      if (!/^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/.test(name)) return undefined;
      const path = `node_modules/${name}/package.json`;
      if (path.split('/').length - 1 > walk.limits.maxDepth) {
        walk.skipped.add(`deeper than ${walk.limits.maxDepth} levels: ${path}`);
        return undefined;
      }
      if (!requested.has(path) && walk.paths.length + requested.size >= walk.limits.maxFiles) {
        walk.skipped.add(`more than ${walk.limits.maxFiles} files: ${path}`);
        return undefined;
      }
      requested.add(path);
      const text = await Effect.runPromise(orUndefined(readBounded(walk, path, true)));
      if (text === undefined) walk.skipped.add(`unavailable installed package manifest: ${path}`);
      return text;
    },
  };
}
