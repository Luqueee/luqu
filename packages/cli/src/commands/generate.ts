import { prepareBinding } from '../project';
import { context } from './options';
import type { CheckedProject, CommandOptions, GeneratedProject } from './options';

/** Discovers source-backed bindings and writes their generated contracts. */
export async function generateProjects(
  options: CommandOptions = {},
): Promise<readonly GeneratedProject[]> {
  const { cwd, registry, signal, luqu } = await context(options);
  const generated: GeneratedProject[] = [];
  for (const [name, binding] of Object.entries(luqu.sources())) {
    if (options.project !== undefined && options.project !== name) continue;
    signal.throwIfAborted();
    const files = await prepareBinding({ cwd, name, ...binding, registry, signal, write: true });
    generated.push({ project: name, files });
  }
  return generated;
}

/** Compares generated files with a fresh generation without writing anything (`luqu generate --check`). */
export async function checkProjects(
  options: CommandOptions = {},
): Promise<readonly CheckedProject[]> {
  const { cwd, registry, signal, luqu } = await context(options);
  const checked: CheckedProject[] = [];
  for (const [name, binding] of Object.entries(luqu.sources())) {
    if (options.project !== undefined && options.project !== name) continue;
    signal.throwIfAborted();
    const stale = await prepareBinding({ cwd, name, ...binding, registry, signal, write: false });
    checked.push({ project: name, stale });
  }
  return checked;
}
