import type { HttpCredentials } from '../../../protocols/clients/http';
import type { HttpContract } from '../../../protocols/contracts/http';

/** The typed HTTP client of a resource with a `url`, built from a contract; see `Tinfra.bind` with `contract`. */
export function httpClient(contract: HttpContract, credentials?: HttpCredentials) {
  return async (outputs: Readonly<Record<string, string>>): Promise<unknown> => {
    if (outputs['url'] === undefined) throw new TypeError('A resource with a contract needs a url');
    // Loaded here so that importing `tinfra` does not load the HTTP adapter.
    const { createHttpClient } = await import('../../../protocols/clients/http');
    return createHttpClient({
      baseUrl: outputs['url'],
      contract,
      ...(credentials === undefined ? {} : { credentials }),
    });
  };
}
