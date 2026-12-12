import type { NestletClientOptions, WorkspaceOptions } from '@nestlet/client';
import type { WorkspaceRuntime } from '../runtime';

/** What Nestlet needs to start one workspace: image, command, guest port and environment. */
export type NestletWorkspace = WorkspaceOptions;

/**
 * Runs workspaces in Nestlet microVMs, through its TypeScript client.
 *
 * Install `@nestlet/client` 0.1.1 next to Luqu; it is loaded only when a workspace starts.
 *
 * @param options - A Nestlet host to launch, or the socket of one that is already running.
 * @returns A runtime for {@link workspaces}.
 */
export function nestlet(options: NestletClientOptions): WorkspaceRuntime<NestletWorkspace> {
  return {
    kind: 'nestlet',
    async connect() {
      try {
        // The optional client must not be loaded when importing the workspaces package.
        const { createNestletClient } = await import('@nestlet/client');
        return createNestletClient(options);
      } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND')
          throw new Error('Missing optional dependency "@nestlet/client"; install version 0.1.1', {
            cause: error,
          });
        throw error;
      }
    },
  };
}
