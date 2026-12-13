/** Options of {@link addProject}. */
export interface AddOptions {
  /** The project that holds `tinfra.config.ts`; defaults to the working directory. */
  readonly cwd?: string;
  /** The project to add, relative to `cwd`; `.` for a repository that holds one project. */
  readonly path: string;
  /** Do not ask: declare what is recognized with high or medium confidence. */
  readonly yes?: boolean;
  /** Start it as a local `process` or as a `container`, instead of by what the project declares most. */
  readonly run?: 'local' | 'container';
  /** Answers a question; defaults to the terminal. */
  readonly ask?: (question: string) => Promise<string>;
}

/** What {@link addProject} did. */
export interface AddResult {
  /** The binding name: the folder name, with a suffix when it was taken. */
  readonly name: string;
  readonly chosen: 'process' | 'container' | 'none';
  /** Ways to start it that were not chosen. */
  readonly alternatives: readonly string[];
  /** Whether `tinfra.config.ts` was changed. */
  readonly wrote: boolean;
}
const runFlag = '--run=';

/** The options of `tinfra add <path> [--yes] [--run=local|container]`, or undefined when they are not valid. */
export function parseAdd(args: readonly string[]): AddOptions | undefined {
  const paths = args.filter((arg) => !arg.startsWith('--'));
  const run = args.find((arg) => arg.startsWith(runFlag))?.slice(runFlag.length);
  const known = args.every(
    (arg) => !arg.startsWith('--') || arg === '--yes' || arg.startsWith(runFlag),
  );
  const [path] = paths;
  if (!known || path === undefined || paths.length !== 1) return undefined;
  if (run !== undefined && run !== 'local' && run !== 'container') return undefined;
  return { path, yes: args.includes('--yes'), ...(run === undefined ? {} : { run }) };
}
