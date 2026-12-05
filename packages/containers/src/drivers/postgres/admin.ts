import type { Client } from 'pg';
import { loadPostgres } from './loader';

/** Quotes an identifier; every database Luqu creates has a name it generated. */
export const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** The same server and credentials, another database. */
export function urlOf(url: string, database: string): string {
  const next = new URL(url);
  next.pathname = `/${encodeURIComponent(database)}`;
  return next.toString();
}

/**
 * Runs `use` with a connection to the maintenance database of the server at `url`, and always
 * closes it. Aborting `signal` closes the connection, which rejects whatever is in flight.
 */
export async function withAdmin<T>(
  url: string,
  signal: AbortSignal,
  use: (client: Client) => Promise<T>,
): Promise<T> {
  const Client = await loadPostgres();
  const client = new Client({ connectionString: urlOf(url, 'postgres') });
  const abort = () => void client.end().catch(() => {});
  signal.addEventListener('abort', abort, { once: true });
  try {
    await client.connect();
    return await use(client);
  } finally {
    signal.removeEventListener('abort', abort);
    await client.end().catch(() => {});
  }
}
