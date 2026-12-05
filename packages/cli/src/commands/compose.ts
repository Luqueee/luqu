import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { compose, renderInfra } from '@luqu/compose';
import { log } from '../report';

/**
 * Reads Compose files without starting anything and writes the typed outline of their services to
 * `.luqu/<name>/infra.ts` (`luqu compose <name> <file>...`); with `check` it only compares.
 */
export async function composeInfra(options: {
  readonly cwd?: string;
  readonly name: string;
  readonly files: readonly string[];
  readonly check: boolean;
}): Promise<void> {
  const cwd = options.cwd ?? process.cwd();
  const path = resolve(cwd, '.luqu', options.name, 'infra.ts');
  const text = renderInfra(compose(options.files, { cwd }).topology);
  if (options.check) {
    const current = await readFile(path, 'utf8').catch(() => undefined);
    if (current !== text)
      throw new Error(`${path} is out of date. Run luqu compose ${options.name} <file>.`);
    log.success(`Up to date ${path}`);
    return;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
  log.success(`Wrote ${path}`);
}
