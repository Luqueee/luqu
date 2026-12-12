import type { Dialect } from '../../../runtime/databases';

/** MySQL identifiers in backticks and `?` parameters. */
export const mysqlDialect: Dialect = {
  quote: (name) => `\`${name.replaceAll('`', '``')}\``,
  placeholder: () => '?',
};
