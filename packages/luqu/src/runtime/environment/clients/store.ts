import type { Resource } from '../../resources';

/**
 * The key-value client of a resource that holds keys; see `Luqu.bind` with `store`.
 *
 * @throws At the first session that opens it, if the resource offers no client.
 */
export function storeClient(
  outputs: Readonly<Record<string, string>>,
  resource: Resource,
): Promise<unknown> {
  if (!resource.store) throw new Error('This resource offers no key-value client');
  return resource.store.client(outputs);
}
