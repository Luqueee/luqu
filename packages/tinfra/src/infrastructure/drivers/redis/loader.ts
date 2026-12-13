import type * as IoRedis from 'ioredis';

/** Loads the Redis client library only when a connection is opened. */
export async function loadRedis(): Promise<typeof IoRedis> {
  try {
    // The client must not be loaded when importing the databases package.
    return await import('ioredis');
  } catch {
    throw new Error('Missing Tinfra dependency "ioredis"; repair your Tinfra installation');
  }
}
