import { Effect } from 'effect';
import type { SchemaSource } from '../model';
import type { RelationalDriver } from './driver';
import { relationalClient } from './client';
import { attempt, open, settle } from './open';

/**
 * The {@link SchemaSource} of a resource whose database is reached through `driver`: reads its
 * catalog and builds its schema-aware client.
 *
 * @param driver - The technology of the database.
 * @param options - `migrate` is the command that brings the database to its current schema.
 * @returns A schema source for `Resource.schema`.
 */
export function relationalSchemaSource(
  driver: RelationalDriver,
  options: { readonly migrate?: readonly string[] } = {},
): SchemaSource {
  return {
    ...(options.migrate === undefined ? {} : { migrate: options.migrate }),
    introspect: (outputs, { signal }) =>
      settle(
        Effect.scoped(
          Effect.gen(function* () {
            const connection = yield* open(driver, outputs, signal, () => {});
            return yield* attempt(() => connection.catalog());
          }),
        ),
        signal,
      ),
    client: (outputs, schema) => relationalClient(driver, outputs, schema),
  };
}
