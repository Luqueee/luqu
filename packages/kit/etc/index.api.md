# Public API: @luqu/kit

<!-- Changes require maintainer review. -->

## Exports

```text
export type { Binding } from 'luqu/project';

export type { ContainerSpec } from 'luqu/project';

export type { DatabaseSpec } from 'luqu/project';

export type { Facts } from 'luqu/project';

export type { ImageBuild } from 'luqu/project';

export { inspect } from 'luqu/project';

export type { InspectOptions } from 'luqu/project';

export type { Kind } from 'luqu/project';

export { KitError } from 'luqu/project';

export type { Manifest } from 'luqu/project';

export type { ManifestBuilder } from 'luqu/project';

export { plan } from 'luqu/project';

export type { PortSetting } from 'luqu/project';

export type { Problem } from 'luqu/project';

export type { ProjectLimits } from 'luqu/project';

export type { Ready } from 'luqu/project';

export { ref } from 'luqu/project';

export type { Ref } from 'luqu/project';

export { secret } from 'luqu/project';

export type { Secret } from 'luqu/project';

export type { ServiceSpec } from 'luqu/project';

export type { Start } from 'luqu/project';

export type { Untrusted } from 'luqu/project';

export { validate } from 'luqu/project';

export type { Value } from 'luqu/project';

export type { WebClientSpec } from 'luqu/project';

export { workspace } from 'luqu/project';

export type { WorkspaceProject } from 'luqu/project';

export { write } from 'luqu/project';

export type { WriteOptions } from 'luqu/project';

export type { WriteResult } from 'luqu/project';

/** Result of comparing manifest data, not a loaded or executed configuration file. */
export interface StartPlanComparison {
    readonly differences: readonly string[];
    readonly unverifiable: readonly string[];
}

/**
 * Compares a plan with supplied service data without loading or executing `luqu.config.ts`.
 * References, secrets and unavailable working directories are reported as unverifiable.
 * Pass `signal` to cancel.
 */
export declare function compareStartPlan(start: StartPlan, spec: ServiceSpec, projectRoot: string, options?: {
    readonly signal?: AbortSignal;
}): Promise<StartPlanComparison>;

/**
 * Converts a fixed-port start plan without running it. Both directories must exist; a cwd
 * outside the project, including through a symlink, is rejected. Pass `signal` to cancel.
 */
export declare function serviceFromStartPlan(start: StartPlan, projectRoot: string, options?: {
    readonly signal?: AbortSignal;
}): Promise<ServiceSpec>;

/** Options of {@link probe}. */
export interface ProbeOptions {
    /** Allows the probe to run what it lists. Without it, or an `allow` list that covers everything, nothing starts. */
    readonly confirm?: boolean;
    /**
     * Executables of services and images of containers that may run without `confirm`; a build is
     * `build:<context>`. The probe refuses unless every command it would run is in the list.
     */
    readonly allow?: readonly string[];
    /** Start only these bindings and what they need; by default all of them. */
    readonly only?: readonly string[];
    /** Hard limit in milliseconds; everything is stopped when it passes. Defaults to 120000. */
    readonly deadlineMs?: number;
    /** The project directory that relative paths of the manifest refer to; defaults to the working directory. */
    readonly root?: string;
    /** Where `secret()` values are read from; defaults to `process.env`. */
    readonly env?: Readonly<Record<string, string | undefined>>;
    /** Where containers run; defaults to Docker through its command line. */
    readonly capabilities?: Capabilities;
}

/** What went wrong with one binding (`*` when it is the whole probe), what to change and the end of its output. */
export interface ProbeProblem extends Problem {
    readonly name: string;
    /** The last lines the program printed, with secret values replaced by `[redacted]`. */
    readonly logTail?: string;
}

/** What {@link probe} found. */
export type ProbeResult = {
    readonly ok: true;
    readonly ready: readonly string[];
} | {
    readonly ok: false;
    readonly problems: readonly ProbeProblem[];
};

/**
 * Starts the bindings of a manifest for real, in a session of their own, and says whether each
 * became ready; when one does not, it says why in terms an agent can act on: the variables the
 * program reported missing, a port open on another address, nothing listening, or how it exited,
 * with the end of its output and secret values replaced by `[redacted]`.
 *
 * It runs project code, so it refuses to start anything unless the caller passes `confirm: true`
 * or allows every command and image it would run, and it lists exactly what it would have run. It
 * has a hard deadline, and stops and releases everything when it ends, when the process is
 * interrupted included. Services inherit the environment of this process.
 *
 * @param manifest - A manifest; an invalid one is reported as problems without starting anything.
 * @param options - Consent, which bindings, the deadline, the project root and the secrets' source.
 */
export declare function probe(manifest: Manifest, options?: ProbeOptions): Promise<ProbeResult>;
```
