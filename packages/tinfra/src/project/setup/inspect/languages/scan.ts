import type { ProjectFiles } from '../files';

/** Source files read per language: more than this and the rest is left to the agent. */
const maxSources = 150;

/** The text of the files with one of `extensions` (excluding tests), up to a bound. */
export async function sources(
  files: ProjectFiles,
  extensions: readonly string[],
  skip: RegExp,
): Promise<{ readonly path: string; readonly text: string }[]> {
  const wanted = files.paths
    .filter((path) => extensions.some((extension) => path.endsWith(extension)) && !skip.test(path))
    .slice(0, maxSources);
  const texts = await Promise.all(wanted.map((path) => files.read(path)));
  return wanted.flatMap((path, index) => {
    const text = texts[index];
    return text === undefined ? [] : [{ path, text }];
  });
}

/** Names captured by `pattern` (group 1) in every text, and, for a pattern with group 2, whether that group matched. */
export function envReads(
  texts: readonly string[],
  pattern: RegExp,
): { readonly name: string; readonly hasDefault: boolean }[] {
  return texts.flatMap((text) =>
    [...text.matchAll(pattern)].map((match) => ({
      name: match[1] ?? '',
      hasDefault: match[2] !== undefined && match[2] !== '',
    })),
  );
}

/** The names read without a default, sorted; a name that is read with a default anywhere is left out. */
export function withoutDefault(
  reads: readonly { readonly name: string; readonly hasDefault: boolean }[],
): string[] {
  const defaulted = new Set(reads.filter((read) => read.hasDefault).map((read) => read.name));
  return [...new Set(reads.map((read) => read.name))]
    .filter((name) => !defaulted.has(name))
    .toSorted();
}
