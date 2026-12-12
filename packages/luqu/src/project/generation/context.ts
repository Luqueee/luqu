import { realpath } from 'node:fs/promises';
import { fiberSourceAdapter, ginSourceAdapter } from '../../sources';
import { expressSourceAdapter, fastifySourceAdapter } from '../../sources';
import type { Bindings, Luqu } from '../../runtime/environment';
import { projects, resolveOutputRoot } from '../config';
import type { AdapterRegistry } from '../config';
import type { CommandOptions } from '../config/options';
import { webAdapter } from '../observation';
import { descriptorAdapter } from './descriptor';

export interface ProjectContext {
  readonly cwd: string;
  readonly registry: AdapterRegistry;
  readonly luqu: Luqu<Bindings>;
  readonly output: string | undefined;
  readonly signal: AbortSignal;
}
export async function context(options: CommandOptions): Promise<ProjectContext> {
  const cwd = await realpath(options.cwd ?? process.cwd());
  const {
    registry,
    luqu,
    output: configuredOutput,
  } = await projects(cwd, options.project, [
    expressSourceAdapter,
    fastifySourceAdapter,
    fiberSourceAdapter,
    ginSourceAdapter,
    descriptorAdapter,
    webAdapter,
  ]);
  const configured = options.output ?? configuredOutput;
  const output = configured === undefined ? undefined : await resolveOutputRoot(cwd, configured);
  return { cwd, registry, luqu, output, signal: options.signal ?? new AbortController().signal };
}
