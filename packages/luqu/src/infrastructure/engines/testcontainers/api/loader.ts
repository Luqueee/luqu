import type { ContainerRuntime } from '../../../../runtime/containers';
import type { TestcontainersLibrary } from './model';
import { createRuntime } from './runtime';

/** Loads the SDK on first use, so importing `luqu/resources` does not load it. */
async function loadLibrary(): Promise<TestcontainersLibrary> {
  try {
    return await import('testcontainers');
  } catch (cause) {
    throw new Error('Missing Luqu dependency "testcontainers"; repair your Luqu installation', {
      cause,
    });
  }
}

/** The runtime over the Testcontainers library, which is loaded only when it is used. */
export function createApiRuntime(): ContainerRuntime {
  return createRuntime(loadLibrary);
}
