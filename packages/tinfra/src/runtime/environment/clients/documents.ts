import type { DocumentClient, DocumentSchemas, KeyValueClient } from '../../databases';
import type { Resource } from '../../resources';

/** What a binding asks for with `documents`: the database, and optionally a schema per collection. */
export interface DocumentOptions {
  readonly database: string;
  readonly collections?: DocumentSchemas;
}

/** The bindings whose client comes from the resource itself: a key-value store or a document database. */
export type KeyedClient = { readonly store: true } | { readonly documents: DocumentOptions };

/** The client such options ask for: collections without a schema are plain documents. */
export type KeyedClientOf<O> = O extends { readonly store: true }
  ? KeyValueClient
  : O extends { readonly documents: { readonly collections: infer C extends DocumentSchemas } }
    ? DocumentClient<C>
    : DocumentClient;

/**
 * The document client of a resource that holds documents; see `Tinfra.bind` with `documents`.
 *
 * @param options - The database and the collection schemas the binding declared.
 * @returns A factory of the client for the outputs of the acquired resource.
 * @throws At the first session that opens it, if the resource offers no document client.
 */
export function documentsClient(options: DocumentOptions) {
  return (outputs: Readonly<Record<string, string>>, resource: Resource): Promise<unknown> => {
    if (!resource.documents) throw new Error('This resource offers no document client');
    return resource.documents.client(outputs, options);
  };
}
