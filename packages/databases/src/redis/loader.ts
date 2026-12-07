import type * as IoRedis from 'ioredis';

/** Loads the optional Redis client library only when a connection is opened. */
export async function loadRedis(): Promise<typeof IoRedis> {
  try {
    // The optional peer must not be loaded when importing the databases package.
    return await import('ioredis');
  } catch {
    throw new Error('Install "ioredis" to use the redis key-value driver');
  }
}
