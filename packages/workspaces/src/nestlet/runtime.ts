import { readFile } from 'node:fs/promises';
import type { NestletClientOptions, WorkspaceOptions } from '@nestlet/client';
import type { WorkspaceRuntime } from '../runtime';

/** What Nestlet needs to start one workspace: image, command, guest port and environment. */
export type NestletWorkspace = WorkspaceOptions;

/** The host description: executable, assets and images, as the Nestlet client takes it. */
type NestletHost = Extract<NestletClientOptions, { host: unknown }>['host'];

function isHost(value: unknown): value is NestletHost {
  return typeof value === 'object' && value !== null && 'executable' in value && 'images' in value;
}

async function resolveOptions(
  source: NestletClientOptions | string,
): Promise<NestletClientOptions> {
  if (typeof source !== 'string') return source;
  const host: unknown = JSON.parse(await readFile(source, 'utf8'));
  // The client validates every asset and image path when the host starts.
  if (!isHost(host)) throw new Error(`Invalid Nestlet host file "${source}"`);
  return { host };
}

/**
 * Runs workspaces in Nestlet microVMs, through its TypeScript client.
 *
 * Install `@nestlet/client` 0.1.1 next to Tinfra; it is loaded only when a workspace starts.
 *
 * @param source - A Nestlet host to launch or the socket of one that is already running, or
 * the path of a JSON file holding the host's `executable`, `assets` and `images`; the file is
 * read when the first workspace starts, not when the project loads.
 * @returns A runtime for {@link workspaces}.
 */
export function nestlet(source: NestletClientOptions | string): WorkspaceRuntime<NestletWorkspace> {
  return {
    kind: 'nestlet',
    async connect() {
      try {
        // The optional client must not be loaded when importing the workspaces package.
        const { createNestletClient } = await import('@nestlet/client');
        const client = createNestletClient(await resolveOptions(source));
        return {
          close: () => client.close(),
          async acquire(spec, options) {
            const lease = await client.acquire(spec, options);
            return {
              failed: lease.failed,
              release: () => lease.release(),
              async ready(readiness) {
                const { host, port } = await lease.ready(readiness);
                return { url: `http://${host}:${port}` };
              },
            };
          },
        };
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
