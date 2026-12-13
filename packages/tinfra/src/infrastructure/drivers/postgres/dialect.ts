import type { Dialect } from '../../../runtime/databases';

/** PostgreSQL identifiers in double quotes and numbered parameters. */
export const postgresDialect: Dialect = {
  quote: (name) => `"${name.replaceAll('"', '""')}"`,
  placeholder: (position) => `$${position}`,
};
