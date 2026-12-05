import { realpath } from 'node:fs/promises';
import { projects } from '../project';

/** Options shared by every command: the same defaults as running `luqu` in a shell. */
export interface CommandOptions {
  /** Project directory holding `luqu.config.ts`; defaults to the working directory. */
  readonly cwd?: string;
  /** Process only this configured project; defaults to all of them in config order. */
  readonly project?: string;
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
  /** Project-relative paths written or confirmed up to date. */
  readonly files: readonly string[];
}

export interface CheckedProject {
  readonly project: string;
  /** Project-relative paths that are missing or differ from a fresh generation. */
  readonly stale: readonly string[];
}

export async function context(options: CommandOptions) {
  const cwd = await realpath(options.cwd ?? process.cwd());
  const { registry, luqu } = await projects(cwd, options.project);
  return { cwd, registry, luqu, signal: options.signal ?? new AbortController().signal };
}
