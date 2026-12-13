import type { ContainerConnection } from './model';
import type { DockerClient } from './client';
import { adapt } from './adapter';
import { createRuntime } from './runtime';

/** Loads the Docker client only when the runtime is used. */
export function createApiRuntime(connection?: ContainerConnection) {
  let client: Promise<DockerClient> | undefined;
  return createRuntime(() => {
    client ??= import('dockerode')
      .catch((cause: unknown) => {
        throw new Error('Missing Tinfra dependency "dockerode"; repair your Tinfra installation', {
          cause,
        });
      })
      .then(({ default: Docker }) => adapt(new Docker(connection)));
    return client;
  });
}
