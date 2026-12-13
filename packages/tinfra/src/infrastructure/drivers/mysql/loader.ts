import type * as MySql from 'mysql2/promise';

/** Loads the MySQL client library only when a connection is opened. */
export async function loadMysql(): Promise<typeof MySql> {
  try {
    // The client must not be loaded when importing the databases package.
    return await import('mysql2/promise');
  } catch {
    throw new Error('Missing Tinfra dependency "mysql2"; repair your Tinfra installation');
  }
}
