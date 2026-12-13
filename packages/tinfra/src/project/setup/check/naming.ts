import type { Manifest, Problem } from '../manifest';

const namePattern = /^[a-z][a-z0-9-]*$/;
const reservedNames = new Set(['constructor', 'prototype']);

/** Names that are unsafe or repeated. */
export function nameProblems(manifest: Manifest): Problem[] {
  const problems: Problem[] = [];
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { name } of manifest.bindings) {
    if (!namePattern.test(name) || reservedNames.has(name))
      problems.push({
        code: 'bad-name',
        message: `"${name}" is not a valid binding name`,
        hint: 'Use lowercase letters, digits and hyphens, starting with a letter (for example "billing-api")',
      });
    if (seen.has(name) && !repeated.has(name)) {
      repeated.add(name);
      problems.push({
        code: 'duplicate-name',
        message: `"${name}" is declared more than once`,
        hint: 'Give each binding its own name',
      });
    }
    seen.add(name);
  }
  return problems;
}

/** A path with `/` separators: Windows separators from an agent that ran on Windows are accepted. */
export function normalizePath(path: string): string {
  return path.replaceAll('\\', '/');
}

/** What is wrong with a path that must stay inside the project, or undefined. */
export function pathProblem(owner: string, field: string, path: string): Problem | undefined {
  const normal = normalizePath(path);
  if (normal.startsWith('/') || /^[A-Za-z]:/.test(normal))
    return {
      code: 'absolute-path',
      message: `${owner}: ${field} "${path}" is an absolute path`,
      hint: 'Use a path relative to the project root, so the configuration works on every machine',
    };
  if (normal.split('/').includes('..'))
    return {
      code: 'path-escape',
      message: `${owner}: ${field} "${path}" leaves the project`,
      hint: 'Keep it inside the project; a project that needs a parent directory is a workspace-level setting',
    };
  return undefined;
}
