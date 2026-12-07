import type { HttpContract } from '@luqu/contracts';
import type { DatabaseSchema, Resource } from '@luqu/runtime';
import { isGenerated } from '../../client-manifest';
import type { Generated } from '../../client-manifest';
import { databaseClient } from './database';
import { httpClient } from './http';
import { storeClient } from './store';

/** What a binding can add next to the outputs of its resource. */
export interface ClientOptions {
  readonly contract?: HttpContract | Generated<unknown>;
  readonly schema?: DatabaseSchema;
  readonly store?: true;
}

/** Builds the `client` the test receives for a resource, from its outputs and the resource itself. */
export type ClientFactory = (
  outputs: Readonly<Record<string, string>>,
  resource: Resource,
) => Promise<unknown>;

/** The client factory of a binding's options, if it asked for one. */
export function clientOf(options: ClientOptions | undefined): ClientFactory | undefined {
  if (isGenerated(options?.contract)) {
    const { service } = options.contract;
    return async (outputs) => {
      if (outputs['url'] === undefined)
        throw new TypeError('A resource with a contract needs a url');
      // Loading here keeps the HTTP adapter out of a cold import.
      const { bindService } = await import('../../client-manifest');
      return bindService(outputs['url'], service);
    };
  }
  if (options?.contract) return httpClient(options.contract);
  if (options?.schema) return databaseClient(options.schema);
  if (options?.store) return storeClient;
  return undefined;
}
