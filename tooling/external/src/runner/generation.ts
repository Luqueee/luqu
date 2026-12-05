/** The name each fixture config binds its service under; the contract is written to `.luqu/<name>/`. */
export const bindings: Readonly<Record<string, string>> = {
  externalExpress: 'mantis',
  externalFastify: 'benchmark',
  externalFiber: 'forms',
  externalGin: 'basic',
};
/** The fixture config imports the contract that `luqu generate` writes, so generation runs on a copy without it. */
export const withoutContract = [
  'cp luqu.config.ts luqu.config.full',
  "sed -i -e '/^import { contract }/d' -e '/^ *contract,$/d' luqu.config.ts",
  'bun /work/packages/cli/dist/commands/bin.js generate',
  'status=$?',
  'mv luqu.config.full luqu.config.ts',
  'exit $status',
].join('; ');
