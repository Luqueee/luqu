import type * as Library from 'testcontainers';

/** The part of the Testcontainers module this engine uses. */
export type TestcontainersLibrary = Pick<
  typeof Library,
  'GenericContainer' | 'getContainerRuntimeClient' | 'PullPolicy'
>;
