import type { DatabaseSchema } from '../schema';

/**
 * Rows of one table, in the order the statement asks for. A statement is data, not SQL: the client
 * has already checked the table, the columns and the values against the generated schema.
 */
export interface SelectStatement {
  readonly table: string;
  /** Columns that must equal a value; `null` matches `NULL`. Never holds `undefined`. */
  readonly where: Readonly<Record<string, unknown>>;
  /** Columns to order by, ascending; empty for no particular order. */
  readonly orderBy: readonly string[];
  readonly limit?: number;
}

/** How many rows of one table match. */
export interface CountStatement {
  readonly table: string;
  /** Same meaning as in {@link SelectStatement}. */
  readonly where: Readonly<Record<string, unknown>>;
}

/** One row to store; the database fills every column that `values` leaves out. */
export interface InsertStatement {
  readonly table: string;
  /** Column and value; never holds `undefined`. May be empty: the row is made of defaults. */
  readonly values: Readonly<Record<string, unknown>>;
}

/** One open connection to a database; disposing it closes the connection. */
export interface RelationalConnection extends AsyncDisposable {
  /**
   * Reads the tables, columns and primary keys of the database.
   *
   * @returns The schema as the database declares it.
   */
  catalog(): Promise<DatabaseSchema>;
  /**
   * Reads rows. Values always travel as parameters, never inside the text of a query.
   *
   * @param statement - What to read; the client has already checked it against the schema.
   * @returns The matching rows.
   */
  select(statement: SelectStatement): Promise<readonly unknown[]>;
  /**
   * Counts rows.
   *
   * @param statement - What to count; the client has already checked it against the schema.
   * @returns How many rows match.
   */
  count(statement: CountStatement): Promise<number>;
  /**
   * Stores one row.
   *
   * @param statement - What to store; the client has already checked it against the schema.
   * @returns The row as the database stored it, generated values included.
   */
  insert(statement: InsertStatement): Promise<unknown>;
}

/**
 * How Tinfra talks to one database technology. A technology is a value that implements this port; the
 * client and introspection import no technology, so a driver can live outside this repository.
 */
export interface RelationalDriver {
  /**
   * Opens a connection to a running database.
   *
   * @param outputs - The outputs of the acquired resource, such as `url`.
   * @param options - `signal` aborts the connection attempt.
   * @returns The connection; the caller disposes it.
   * @throws With a message that never includes the connection URL or credentials.
   */
  connect(
    outputs: Readonly<Record<string, string>>,
    options: { readonly signal: AbortSignal },
  ): Promise<RelationalConnection>;
}
