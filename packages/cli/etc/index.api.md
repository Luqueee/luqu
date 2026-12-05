# Public API: @luqu/cli

<!-- Changes require maintainer review. -->

## Exports

```text
/** Discovers source-backed bindings and writes their generated contracts. */
export declare function generateProjects(options?: CommandOptions): Promise<readonly GeneratedProject[]>;

/** Compares generated files with a fresh generation without writing anything (`luqu generate --check`). */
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

/** Acquires the project's resources and runs its tests. */
export declare function testProjects(options?: CommandOptions): Promise<void>;
```
