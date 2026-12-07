import type * as MySql from 'mysql2/promise';

/** Loads the optional MySQL client library only when a connection is opened. */
export async function loadMysql(): Promise<typeof MySql> {
  try {
    // The optional peer must not be loaded when importing the databases package.
    return await import('mysql2/promise');
  } catch {
    throw new Error('Install "mysql2" to use the mysql database driver');
  }
}
