import { resolve } from 'node:path';
import { context } from './generation';
import type { CommandOptions } from './config/options';

/**
 * Reads the schema of a database binding of a `tinfra` project and writes `.tinfra/<name>/schema.ts`
 * (`tinfra introspect <name>`); with `check` it only compares.
 */
export async function introspectProject(
  options: CommandOptions & { readonly name: string; readonly check: boolean },
): Promise<string> {
  const { cwd, tinfra, signal } = await context(options);
  const { path, stale } = await tinfra.introspect(options.name, {
    dir: resolve(cwd, '.tinfra'),
    check: options.check,
    cwd,
    signal,
  });
  if (stale) throw new Error(`${path} is out of date. Run tinfra introspect ${options.name}.`);
  return path;
}

/**
 * Removes the containers that runs that ended without cleaning up left behind (`tinfra clean`) and
 * says how many.
 *
 * @returns The ids of the containers it removed.
 */
export async function cleanProjects(options: CommandOptions = {}): Promise<readonly string[]> {
  const { tinfra, signal } = await context(options);
  const removed = await tinfra.clean({ signal });
  return removed;
}
