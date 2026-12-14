/** A document as a store holds it; an `_id` that the store generated is given back as a string. */
export type Document = Readonly<Record<string, unknown>>;

/** The values a filter can compare with equality. */
export type FilterValue = string | number | boolean | null;

/** Equality on top-level fields; every field must match. */
export type DocumentFilter = Readonly<Record<string, FilterValue>>;

/** One open connection to a document database; disposing it closes the connection. */
export interface DocumentConnection extends AsyncDisposable {
  /** The documents of a collection that match the filter, ordered by `_id`; at most `limit` when given. */
  find(
    collection: string,
    filter: DocumentFilter,
    limit: number | undefined,
  ): Promise<readonly Document[]>;
  /** How many documents match the filter. */
  count(collection: string, filter: DocumentFilter): Promise<number>;
  /** Stores a document, creating the collection when it is new, and returns it as stored. */
  insert(collection: string, document: Document): Promise<Document>;
}

/**
 * How Tinfra talks to one document database. A technology is a value that implements this port;
 * the client imports no technology, so a driver can live outside this repository.
 */
export interface DocumentDriver {
  /**
   * Opens a connection to a running server.
   *
   * @param outputs - The outputs of the acquired resource, such as `url`.
   * @param options - The `database` to use and a `signal` that aborts the attempt.
   * @returns The connection; the caller disposes it.
   * @throws With a message that never includes the connection URL or credentials.
   */
  connect(
    outputs: Readonly<Record<string, string>>,
    options: { readonly database: string; readonly signal: AbortSignal },
  ): Promise<DocumentConnection>;
}
