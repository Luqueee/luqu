import type { Bindings, Luqu, WebBindingMetadata } from 'luqu';
import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { terminal } from '../add';
import { projects, validateOutputDirectory } from '../project';
import type { AdapterRegistry, observeConfiguredWeb, PlannedGenerator } from '../project';

type ConsentNotice = Parameters<Parameters<typeof observeConfiguredWeb>[3]>[0];
/** Options shared by every command: the same defaults as running `luqu` in a shell. */
export interface CommandOptions {
  /** Project directory holding `luqu.config.ts`; defaults to the working directory. */
  readonly cwd?: string;
  /** Process only this configured project; defaults to all of them in config order. */
  readonly project?: string;
  /** Filter generators by source type, for example `web`. */
  readonly type?: string;
  /** Shared output root; overrides the project configuration. */
  readonly output?: string;
  /** Generate configured sources before executing tests. */
  readonly generate?: boolean;
  /** Test runner for a `luqu` project (`luqu test`): `vitest` (default) or `node:test`. */
  readonly runner?: 'vitest' | 'node:test';
  /** Test files or name filters to run (`luqu test <file>...`); defaults to every test file. */
  readonly files?: readonly string[];
  /** Host only these bindings and what they depend on (`luqu test --only=a,b`); defaults to every resource. */
  readonly only?: readonly string[];
  readonly signal?: AbortSignal;
}

export interface GeneratedProject {
  readonly project: string;
  /** Project-relative paths planned and written, retired, or confirmed up to date. */
  readonly files: readonly string[];
}

export interface CheckedProject {
  readonly project: string;
  /** Project-relative paths that are missing or differ from a fresh generation. */
  readonly stale: readonly string[];
  /** Paths whose current live evidence cannot be established by the offline check. */
  readonly unknown?: readonly string[];
}
export interface ProjectContext {
  readonly cwd: string;
  readonly registry: AdapterRegistry;
  readonly luqu: Luqu<Bindings>;
  readonly output: string | undefined;
  readonly signal: AbortSignal;
}

export async function resolveOutputRoot(cwd: string, output: string | undefined) {
  const selected = output ?? '.luqu';
  if (output !== undefined && output.split(/[\\/]/).includes('..'))
    throw new Error('Output root cannot contain parent-directory traversal');
  const root = resolve(cwd, selected);
  await validateOutputDirectory(
    cwd,
    root,
    `Output root must not contain a symbolic link or file: ${selected}`,
  );
  return root;
}

export async function context(options: CommandOptions): Promise<ProjectContext> {
  const cwd = await realpath(options.cwd ?? process.cwd());
  const { registry, luqu, output: configuredOutput } = await projects(cwd, options.project);
  const configured = options.output ?? configuredOutput;
  const output = configured === undefined ? undefined : await resolveOutputRoot(cwd, configured);
  return {
    cwd,
    registry,
    luqu,
    output,
    signal: options.signal ?? new AbortController().signal,
  };
}
export function assertSelectedType(options: CommandOptions, plans: readonly PlannedGenerator[]) {
  if (options.type !== undefined && plans.length === 0)
    throw new Error(`No generators found for type "${options.type}".`);
}

export function askWebConsent(
  name: string,
  metadata: WebBindingMetadata,
  notice: ConsentNotice,
): Promise<boolean> {
  if ([name, metadata.cwd, String(metadata.port), notice.target].some(metadata.containsProtected))
    throw new Error('Live observation cannot safely disclose its configured target for consent.');
  if (!process.stdin.isTTY || !process.stderr.isTTY)
    throw new Error(
      'Live web observation needs explicit terminal consent; no service or browser was started.',
    );
  return terminal(
    [
      `Live observation will start service "${name}".`,
      `Command: ${JSON.stringify(metadata.command)}`,
      'Protected command arguments are hidden; execution uses the original arguments.',
      `Working directory: ${metadata.cwd}`,
      `Fixed port: ${metadata.port}`,
      `Target: ${notice.target}`,
      `Deadline and limits: ${JSON.stringify(notice.limits)}`,
      `Effects and privacy: ${notice.risks}`,
      `Coverage: ${notice.coverage}`,
      'The service inherits this process environment and its credentials; configured values are not shown.',
      'Type "yes" to allow; anything else declines.',
    ].join('\n'),
  ).then((answer) => answer.trim() === 'yes');
}
