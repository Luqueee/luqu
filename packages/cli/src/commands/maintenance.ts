import { cleanProjects as clean, introspectProject as introspect } from 'tinfra';
import type { CleanupOptions, IntrospectionOptions } from 'tinfra';
import { log } from '../report';

export async function introspectProject(options: IntrospectionOptions): Promise<void> {
  const path = await introspect(options);
  log.success(`${options.check ? 'Up to date' : 'Wrote'} ${path}`);
}
export async function cleanProjects(options: CleanupOptions = {}): Promise<readonly string[]> {
  const removed = await clean(options);
  log.success(
    removed.length === 0
      ? 'Nothing to remove'
      : `Removed ${removed.length} container(s) left by runs that ended without cleaning up`,
  );
  return removed;
}
