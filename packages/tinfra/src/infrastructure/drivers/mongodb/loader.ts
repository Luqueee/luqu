import type * as MongoDb from 'mongodb';

/** Loads the MongoDB client library only when a connection is opened. */
export async function loadMongo(): Promise<typeof MongoDb> {
  try {
    // The client must not be loaded when importing the databases package.
    return await import('mongodb');
  } catch {
    throw new Error('Missing Tinfra dependency "mongodb"; repair your Tinfra installation');
  }
}
