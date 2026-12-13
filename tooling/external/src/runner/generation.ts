/** The name each fixture config binds its service under; the contract is written to `.tinfra/<name>/`. */
export const bindings: Readonly<Record<string, string>> = {
  externalExpress: 'mantis',
  externalFastify: 'benchmark',
  externalFiber: 'forms',
  externalGin: 'basic',
};
/** The fixture config imports the contract that `tinfra generate` writes, so generation runs on a copy without it. */
export const withoutContract = [
  'cp tinfra.config.ts tinfra.config.full',
  "sed -i -e '/^import { contract }/d' -e '/^ *contract,$/d' tinfra.config.ts",
  'bun /work/packages/cli/dist/commands/bin.js generate',
  'status=$?',
  'mv tinfra.config.full tinfra.config.ts',
  'exit $status',
].join('; ');
