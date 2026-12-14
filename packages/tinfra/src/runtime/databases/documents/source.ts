import type { DocumentSource } from '../model';
import { documentClient } from './client';
import type { DocumentDriver } from './driver';

/**
 * The {@link DocumentSource} of a resource whose database is reached through `driver`.
 *
 * @param driver - The technology of the database.
 * @returns A source for `Resource.documents`.
 */
export function documentSource(driver: DocumentDriver): DocumentSource {
  return {
    client: (outputs, options) => documentClient(driver, outputs, options),
  };
}
