/** Options of {@link addProject}. */
export interface AddOptions {
  /** The project that holds `luqu.config.ts`; defaults to the working directory. */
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
  /** Whether `luqu.config.ts` was changed. */
  readonly wrote: boolean;
}
