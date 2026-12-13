import type { KeyValueSource } from '../model';
import { keyValueClient } from './client';
import type { KeyValueDriver } from './driver';

/**
 * The {@link KeyValueSource} of a resource whose store is reached through `driver`.
 *
 * @param driver - The technology of the store.
 * @returns A source for `Resource.store`.
 */
export function keyValueSource(driver: KeyValueDriver): KeyValueSource {
  return { client: (outputs) => keyValueClient(driver, outputs) };
}
