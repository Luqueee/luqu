import type { DatabaseSchema } from '../../schema';
import type { InsertStatement } from '../driver';

/** How one SQL technology writes the parts of a statement that differ between technologies. */
export interface Dialect {
  /** Quotes an identifier (a table or column name). */
  readonly quote: (name: string) => string;
  /** Writes the placeholder of the parameter at `position`, counting from 1 (`$1`, `?`, `:1`). */
  readonly placeholder: (position: number) => string;
}

/** A parameterized query: the text never contains a value. */
export interface SqlQuery {
  readonly text: string;
  readonly values: readonly unknown[];
}

/** The kind of integrity rule a statement broke. */
export type ConstraintKind = 'unique' | 'foreignKey' | 'notNull' | 'check';

/** What a driver recognizes in a native error that reports a broken integrity rule. */
export interface ConstraintInfo {
  readonly kind: ConstraintKind;
  /** The column involved, when the database says which. */
  readonly column?: string;
}

/**
 * What a technology provides to give each test its private database. Tinfra owns the rest of the
 * lifecycle: names, the migrated template, one copy per scope and the final sweep.
 */
export interface IsolationSpec<Conn> {
  /** The URL of the maintenance database of the same server and credentials. */
  adminUrl(url: string): string;
  /** The URL of another database of the same server and credentials. */
  databaseUrl(url: string, name: string): string;
  /**
   * Refuses a server that cannot isolate databases.
   *
   * @throws A `TinfraError` with code `isolation_unsupported` and a message without credentials.
   */
  check(admin: Conn): Promise<void>;
  /** Creates an empty database that nobody else uses. */
  createTemplate(admin: Conn, name: string): Promise<void>;
  /** Creates `to` as a copy of `from`. */
  copy(admin: Conn, from: string, to: string): Promise<void>;
  /** Drops a database, closing whatever is connected to it; no error when it does not exist. */
  drop(admin: Conn, name: string): Promise<void>;
  /** The names of every database that starts with `prefix`. */
  list(admin: Conn, prefix: string): Promise<readonly string[]>;
}

/**
 * Everything one SQL technology provides. Tinfra builds the statements from the dialect, checks them
 * against the schema, and owns cancellation and lifecycle, so a technology is a value of this
 * shape and nothing else.
 *
 * @typeParam Conn - The native connection of the technology.
 * @remarks `signal` is only given to `connect`: cancelling an operation in flight is done by
 * closing the connection, which every operation must therefore tolerate.
 */
export interface RelationalDriverSpec<Conn> {
  /** Stable lowercase name of the technology, used in messages. */
  readonly name: string;
  readonly dialect: Dialect;
  /**
   * Opens a native connection.
   *
   * @throws With a message that never includes the connection URL or credentials.
   */
  connect(
    outputs: Readonly<Record<string, string>>,
    options: { readonly signal: AbortSignal },
  ): Promise<Conn>;
  /** Closes a connection once; Tinfra never calls it twice. */
  close(connection: Conn): Promise<void>;
  /** Runs a query and returns its rows (those of `RETURNING` included). */
  query(connection: Conn, query: SqlQuery): Promise<readonly unknown[]>;
  /**
   * Stores one row and returns it as stored. Only for a technology whose `INSERT` cannot return the
   * row (no `RETURNING`): Tinfra otherwise builds `INSERT ... RETURNING *` from the dialect.
   */
  readonly insert?: (connection: Conn, statement: InsertStatement) => Promise<unknown>;
  /** Reads tables, columns and primary keys as the database declares them. */
  catalog(connection: Conn): Promise<DatabaseSchema>;
  /** Recognizes a native error that reports a broken integrity rule. */
  constraint?(error: unknown): ConstraintInfo | undefined;
  readonly isolation?: IsolationSpec<Conn>;
}

/** A spec that can isolate databases. */
export type IsolatingSpec<Conn> = RelationalDriverSpec<Conn> & {
  readonly isolation: IsolationSpec<Conn>;
};
