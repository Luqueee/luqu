# Public API: @luqu/cli

<!-- Changes require maintainer review. -->

## Exports

```text
/**
 * Reads one project, says what it recognizes and why, and declares it in `luqu.config.ts` after
 * the developer confirms (`luqu add <path>`). It never runs project code. A library, a module or
 * a project it does not recognize is reported and changes nothing. An existing configuration is
 * extended with the new binding; a shape that cannot be extended is left alone and the binding to
 * add is printed.
 *
 * @param options - The project, whether to ask, and how to start it when there is a choice.
 * @returns What was chosen and whether the configuration changed.
 * @throws If a question is needed and nothing can answer it, or the manifest is not valid.
 */
export declare function addProject(options: AddOptions): Promise<AddResult>;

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

/** Discovers source-backed bindings and writes their generated contracts. */
export declare function generateProjects(options?: CommandOptions): Promise<readonly GeneratedProject[]>;

/** Compares generated files with fresh generation without writing anything. */
export declare function checkProjects(options?: CommandOptions): Promise<readonly CheckedProject[]>;

/**
 * Removes the containers that runs that ended without cleaning up left behind (`luqu clean`) and
 * says how many.
 *
 * @returns The ids of the containers it removed.
 */
export declare function cleanProjects(options?: CommandOptions): Promise<readonly string[]>;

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

/** Acquires the project's resources and runs its tests. */
export declare function testProjects(options?: CommandOptions): Promise<void>;
```
