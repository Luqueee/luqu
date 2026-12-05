import { resolve } from 'node:path';
import { log } from '../report';
import { context } from './options';
import type { CommandOptions } from './options';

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
 * Removes the containers that runs that ended without cleaning up left behind (`luqu clean`) and
 * says how many.
 *
 * @returns The ids of the containers it removed.
 */
export async function cleanProjects(options: CommandOptions = {}): Promise<readonly string[]> {
  const { luqu, signal } = await context(options);
  const removed = await luqu.clean({ signal });
  log.success(
    removed.length === 0
      ? 'Nothing to remove'
      : `Removed ${removed.length} container(s) left by runs that ended without cleaning up`,
  );
  return removed;
}
