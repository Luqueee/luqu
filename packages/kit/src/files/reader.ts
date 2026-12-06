import type { Dirent } from 'node:fs';
import { open, readdir, realpath, stat } from 'node:fs/promises';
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

async function visitLink(walk: Walk, path: string): Promise<void> {
  const target = await realpath(join(walk.root, path)).catch(() => undefined);
  if (target === undefined || !inside(walk.real, target)) {
    walk.skipped.add(`link leaves the project: ${path}`);
    return;
  }
  if ((await stat(target)).isFile()) walk.paths.push(path);
}

async function visitEntry(walk: Walk, path: string, entry: Dirent, depth: number): Promise<void> {
  if (entry.isSymbolicLink()) return visitLink(walk, path);
  if (entry.isFile()) {
    walk.paths.push(path);
    return;
  }
  if (!entry.isDirectory() || skippedDirectories.has(entry.name)) return;
  if (depth >= walk.limits.maxDepth) {
    walk.skipped.add(`deeper than ${walk.limits.maxDepth} levels: ${path}`);
    return;
  }
  await visit(walk, path, depth + 1);
}

async function visit(walk: Walk, directory: string, depth: number): Promise<void> {
  const entries = await readdir(join(walk.root, directory), { withFileTypes: true });
  for (const entry of entries.toSorted((a, b) => a.name.localeCompare(b.name))) {
    if (walk.paths.length >= walk.limits.maxFiles) {
      walk.skipped.add(`more than ${walk.limits.maxFiles} files: the rest is not listed`);
      return;
    }
    await visitEntry(
      walk,
      directory === '' ? entry.name : `${directory}/${entry.name}`,
      entry,
      depth,
    );
  }
}

async function readBounded(walk: Walk, path: string): Promise<string | undefined> {
  const real = await realpath(join(walk.root, path)).catch(() => undefined);
  if (real === undefined || !inside(walk.real, real)) return undefined;
  const handle = await open(real, 'r');
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, walk.limits.maxBytes);
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, 0);
    if (size > length) walk.skipped.add(`read only the first ${length} bytes: ${path}`);
    return buffer.toString('utf8');
  } finally {
    await handle.close();
  }
}

/**
 * Lists a project without running anything in it: no link that leaves the root is followed, big
 * trees and big files are cut, and dependency and build directories are not entered.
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
  await visit(walk, '', 0);
  const listed = new Set(walk.paths);
  return {
    paths: walk.paths.toSorted(),
    skipped: () => [...walk.skipped].toSorted(),
    read: async (path) => (listed.has(path) ? readBounded(walk, path) : undefined),
  };
}
