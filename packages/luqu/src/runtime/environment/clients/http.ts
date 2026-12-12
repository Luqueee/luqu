import type { HttpContract } from '@luqu/contracts';

/** The typed HTTP client of a resource with a `url`, built from a contract; see `Luqu.bind` with `contract`. */
export function httpClient(contract: HttpContract) {
  return async (outputs: Readonly<Record<string, string>>): Promise<unknown> => {
    if (outputs['url'] === undefined) throw new TypeError('A resource with a contract needs a url');
    // Loaded here so that importing `luqu` does not load the HTTP adapter.
    const { createHttpClient } = await import('../../../clients/http');
    return createHttpClient({ baseUrl: outputs['url'], contract });
  };
}
