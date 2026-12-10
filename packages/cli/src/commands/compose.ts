import { resolve } from 'node:path';
import { compose } from '@luqu/compose';
import { safeProjectOutputs } from '../project';
import { log } from '../report';
import { resolveOutputRoot } from './options';

/**
 * Reads Compose files without starting anything and writes the typed outline of their services to
 * `<output>/<name>/infra.ts` (`luqu compose <name> <file>...`); the default output is `.luqu`.
 * This standalone command does not load `luqu.config.ts`.
 */
export async function composeInfra(options: {
  readonly cwd?: string;
  readonly name: string;
  readonly files: readonly string[];
  readonly check: boolean;
  readonly output?: string;
}): Promise<void> {
  const cwd = resolve(options.cwd ?? process.cwd());
  const outputRoot = await resolveOutputRoot(cwd, options.output);
  const plan = await compose(options.files, { cwd, name: options.name }).generator.plan({
    cwd,
    outputRoot,
    signal: new AbortController().signal,
  });
  await safeProjectOutputs(cwd, plan.outputs);
  const [output] = plan.outputs;
  if (output === undefined) throw new Error('Compose generation did not plan an infra output');
  const path = resolve(cwd, output);
  if (options.check) {
    if (plan.stale.length)
      throw new Error(
        `${path} is out of date. Run luqu compose ${options.name} <file>...${options.output === undefined ? '' : ` --output ${options.output}`}.`,
      );
    log.success(`Up to date ${path}`);
    return;
  }
  await plan.write();
  log.success(`Wrote ${path}`);
}
