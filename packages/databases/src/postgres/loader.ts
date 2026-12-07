import type { Client } from 'pg';

/** Loads the optional PostgreSQL driver only when a connection is opened. */
export async function loadPostgres(): Promise<typeof Client> {
  try {
    // The optional peer must not be loaded when importing the containers package.
    return (await import('pg')).Client;
  } catch {
    throw new Error('Install "pg" to use postgres schema introspection');
  }
}
