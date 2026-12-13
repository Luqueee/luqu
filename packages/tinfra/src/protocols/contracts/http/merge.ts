import type { PortableHttpContract } from './model';

/** Collects items by id: the same id with equal content counts once, different content is `conflict`. */
function byId<T extends { readonly id: string }>(
  items: readonly T[],
  same: (a: T, b: T) => boolean,
  conflict: (item: T, known: T) => string,
): T[] {
  const known = new Map<string, T>();
  for (const item of items) {
    const previous = known.get(item.id);
    if (previous && !same(previous, item)) throw new Error(conflict(item, previous));
    known.set(item.id, item);
  }
  return [...known.values()];
}

/**
 * Joins the contracts of several documents into the contract of one service.
 *
 * Sources and schemas are identified by id (document-qualified), so the same document or schema
 * reached from two contracts counts once; a different content under the same id is an error. An
 * operation id used twice names both documents.
 *
 * @param contracts - Contracts to join, in order; at least one.
 * @returns A contract with every source, schema and operation.
 * @throws If `contracts` is empty, an id carries different content, or an operation id repeats.
 */
export function mergeContracts(contracts: readonly PortableHttpContract[]): PortableHttpContract {
  if (contracts.length === 0) throw new Error('Nothing to merge');
  return {
    version: 1,
    protocol: 'http',
    sources: byId(
      contracts.flatMap((contract) => contract.sources),
      (a, b) => a.sha256 === b.sha256,
      (item) => `Document ${item.id} has two different contents`,
    ),
    schemas: byId(
      contracts.flatMap((contract) => contract.schemas),
      (a, b) => JSON.stringify(a.schema) === JSON.stringify(b.schema),
      (item) => `Schema ${item.id} has two different definitions`,
    ),
    operations: byId(
      contracts.flatMap((contract) => contract.operations),
      () => false,
      (item, known) => `Operation ${item.id} is defined in ${known.source} and in ${item.source}`,
    ),
  };
}
