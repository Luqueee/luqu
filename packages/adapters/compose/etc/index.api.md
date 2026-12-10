# Public API: @luqu/compose

<!-- Changes require maintainer review. -->

## Exports

````text
/** Named string outputs for each service. */
export type Services = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** A statically analyzed Compose stack.
 * @typeParam S - The services and their declared output names.
 */
export interface ComposeImporter<S extends Services = Services> extends Importer<S> {
    readonly kind: 'luqu.compose';
    readonly topology: Topology;
    readonly generator: GeneratorCapability;
}

/** Options for loading Compose sources and naming their generated infra type. */
export interface ComposeOptions extends SourceOptions {
    /** Required when multiple input files or a basename/output collision makes the name ambiguous. */
    readonly name?: string;
}

/** Reads Compose sources and describes their services without starting them.
 * @typeParam S - The generated service output types.
 * @param files - Compose file paths or inline fragments, in merge order.
 * @param options - Working directory and interpolation variables.
 * @returns A Compose importer containing the topology and service resources.
 * @throws ComposeError when a source is invalid or unsupported.
 * @remarks Published host ports are always randomly assigned, even when the source pins one.
 * @example
 * ```ts
 * export default luqu.use(compose<Infra>('./compose.yaml')).bind('api', ({ db }) => service({ ... }));
 * ```
 */
export declare function compose<S extends Services = Services>(files: ComposeInput | readonly ComposeInput[], options?: ComposeOptions): ComposeImporter<S>;

/**
 * Renders the value-free TypeScript interface for the stack's outputs.
 * @param topology - Validated Compose topology.
 * @returns Deterministic generated TypeScript text.
 * @example
 * ```ts
 * writeFileSync('.luqu/stack/infra.ts', renderInfra(compose('./compose.yaml').topology));
 * ```
 */
export declare function renderInfra(topology: Topology): string;

/** A Compose path or an inline fragment. */
export type ComposeInput = string | {
    readonly services?: Record<string, unknown>;
    readonly [k: `x-${string}`]: unknown;
};

/** A collection of problems in Compose inputs. */
export declare class ComposeError extends Error {
    /** Problems found while reading or validating the inputs. */
    readonly diagnostics: readonly ComposeDiagnostic[];
    /**
     * Creates an error for all discovered problems.
     * @param diagnostics - The problems to report.
     */
    constructor(diagnostics: readonly ComposeDiagnostic[]);
}

/** A named, located problem in the Compose input; it is never ignored. */
export interface ComposeDiagnostic {
    readonly service?: string;
    /** The Compose key that is not supported or is wrong, such as `build` or `network_mode`. */
    readonly key?: string;
    readonly message: string;
}
````

## Referenced, not exported

```text
/** Source resolution and interpolation settings. */
export interface SourceOptions {
    /** Directory for relative input paths. */
    readonly cwd?: string;
    /** Explicit variables, taking precedence over the project .env file. */
    readonly env?: Readonly<Record<string, string>>;
}

/** One Compose file in memory: where it came from and its text. Inline fragments have no path. */
export interface ComposeFile {
    readonly name: string;
    readonly text: string;
}

/** `x-luqu` hints a service carries because Compose cannot say them. */
export interface ServiceHints {
    /** Where the schema of a database service comes from (reserved; read by `luqu introspect`). */
    readonly schema?: string;
    /** Where the HTTP contract of a service is discovered (reserved). */
    readonly source?: string;
}

/** One service of the supported Compose subset, after files are merged and variables resolved. */
export interface ServiceTopology {
    readonly name: string;
    readonly image: string;
    /** Container ports to publish on the host, in declaration order; the host side is always random. */
    readonly ports: readonly number[];
    readonly environment: Readonly<Record<string, string>>;
    /** Names of the services this one waits for. */
    readonly dependsOn: readonly string[];
    /** Whether the service declares a healthcheck (`up --wait` then waits for it to be healthy). */
    readonly healthcheck: boolean;
    readonly hints: ServiceHints;
}

/** What static analysis produces: nothing was started to build it. */
export interface Topology {
    /** The merged sources exactly as handed to `docker compose` (one file per input, in order). */
    readonly files: readonly ComposeFile[];
    /** Variables that interpolation resolved, handed to `docker compose` unchanged. */
    readonly env: Readonly<Record<string, string>>;
    readonly services: Readonly<Record<string, ServiceTopology>>;
}
```
