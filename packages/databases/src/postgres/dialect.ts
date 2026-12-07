import type { Dialect } from '@luqu/runtime';

/** PostgreSQL identifiers in double quotes and numbered parameters. */
export const postgresDialect: Dialect = {
  quote: (name) => `"${name.replaceAll('"', '""')}"`,
  placeholder: (position) => `$${position}`,
};
