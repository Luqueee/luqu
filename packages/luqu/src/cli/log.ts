import { createConsola, LogLevels } from 'consola';

/**
 * How the `luqu` command reports what it does: levels with icons and color on a terminal, plain
 * lines without one (or with `NO_COLOR`), success and info on standard output, warn and error on
 * standard error.
 *
 * @remarks The level is explicit because consola goes quiet under `NODE_ENV=test` by default, and
 * a command must not.
 */
export const log = createConsola({ level: LogLevels.info, formatOptions: { date: false } });
