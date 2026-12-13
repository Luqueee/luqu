import type { Client } from 'pg';

/** Loads the PostgreSQL driver only when a connection is opened. */
export async function loadPostgres(): Promise<typeof Client> {
  try {
    // The driver must not be loaded when importing the containers package.
    return (await import('pg')).Client;
  } catch {
    throw new Error('Missing Tinfra dependency "pg"; repair your Tinfra installation');
  }
}
