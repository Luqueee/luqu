import type { Dialect } from '@luqu/runtime';

/** MySQL identifiers in backticks and `?` parameters. */
export const mysqlDialect: Dialect = {
  quote: (name) => `\`${name.replaceAll('`', '``')}\``,
  placeholder: () => '?',
};
