import { Effect, Exit, Result } from 'effect';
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

const refused = () => new Error('Postgres client connection failed');

/**
 * Opens a connected client. A client that fails to connect, or whose attempt is interrupted, is
 * closed; one that connects belongs to the caller.
 */
export const openClient = (url: string | undefined) =>
  Effect.gen(function* () {
    const Client = yield* Effect.tryPromise({ try: loadPostgres, catch: (cause) => cause });
    const client = yield* Effect.try({
      try: () => new Client({ connectionString: url }),
      catch: refused,
    });
    yield* Effect.tryPromise({ try: () => client.connect(), catch: refused }).pipe(
      Effect.onExit((exit) =>
        Exit.isSuccess(exit)
          ? Effect.void
          : Effect.promise(() => client.end().catch(() => undefined)),
      ),
    );
    return client;
  });

/**
 * A connection to the maintenance database of the server at `url`, closed when the scope ends.
 * Interrupting the program closes it, which rejects whatever is in flight.
 */
export const adminClient = (url: string) =>
  Effect.acquireRelease(openClient(urlOf(url, 'postgres')), (client: Client) =>
    Effect.promise(() => client.end().catch(() => undefined)),
  );

/** Runs an Effect at the edge: its failure rejects as it is, and `signal` interrupts it. */
export async function settle<A, E>(program: Effect.Effect<A, E>, signal?: AbortSignal): Promise<A> {
  const result = await Effect.runPromise(Effect.result(program), signal ? { signal } : undefined);
  if (Result.isFailure(result)) throw result.failure;
  return result.success;
}
