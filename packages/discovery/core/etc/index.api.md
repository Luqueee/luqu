# Public API: @luqu/discovery

<!-- Changes require maintainer review. -->

## Exports

```text
export declare function defineSourceAdapter<TOptions, TContract>(definition: SourceAdapterDefinition<TOptions, TContract>): SourceAdapter<TContract>;

export interface SourceContext {
    /** Directory of the Luqu configuration; relative paths in a source resolve against it. */
    readonly cwd: string;
    readonly signal: AbortSignal;
}

/**
 * A framework or format that can turn a configured source into a contract.
 * `source` is the raw `source` object of a service in the configuration, `kind` included.
 */
export interface SourceAdapter<TContract> {
    readonly kind: string;
    /** Changing the version invalidates every cached discovery of this adapter. */
    readonly version: string;
    readonly discover: (source: unknown, context: SourceContext) => Promise<ImportResult<TContract>>;
    /**
     * Digest of everything the discovery result depends on (sources, toolchain, adapter code).
     * Returns `undefined` when the inputs cannot be fingerprinted safely, which disables caching.
     */
    readonly fingerprint: (source: unknown, context: SourceContext) => Promise<string | undefined>;
}

export interface SourceAdapterDefinition<TOptions, TContract> {
    readonly kind: string;
    readonly version: string;
    /** Validates and normalises the raw source; throws with an actionable message. */
    readonly decode: (source: unknown) => TOptions;
    readonly discover: (options: TOptions, context: SourceContext) => Promise<ImportResult<TContract>>;
    readonly fingerprint: (options: TOptions, context: SourceContext) => Promise<string | undefined>;
}

export declare function sha256(value: string | Uint8Array): string;

export declare function treeDigest(path: string, options?: {
    readonly sourceFilter?: RegExp;
    readonly inspectSource?: (name: string, text: string) => void;
}): Promise<string>;

export interface ImportDiagnostic {
    readonly code: string;
    readonly message: string;
    readonly source?: string;
    readonly pointer?: string;
}

export interface ImportResult<TContract> {
    readonly contract: TContract;
    readonly diagnostics: readonly ImportDiagnostic[];
}

export interface ContractImporter<TOptions, TResult> {
    readonly id: string;
    readonly version: string;
    readonly sourceFormat: string;
    readonly requiredCapabilities: readonly string[];
    readonly load: (options: TOptions) => TResult;
}

export interface RoutePattern {
    readonly params: readonly string[];
    readonly template: string;
}

export declare function parseRoutePattern(pattern: string, options?: {
    readonly trailingSlash?: boolean;
}): RoutePattern | undefined;

export declare const httpMethods: readonly ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export type DiscoveryMethod = (typeof httpMethods)[number];

export interface OperationSelection {
    readonly id: string;
    readonly path: string;
    readonly method?: DiscoveryMethod;
}

export declare function validateSelections(selections: readonly OperationSelection[]): string | undefined;

export interface ExpressSourceOptions {
    readonly root: string;
    readonly entry: string;
    readonly operation: {
        readonly id: string;
        readonly path: string;
        readonly method?: DiscoveryMethod;
    };
}

export interface ExpressSourceConfig extends ExpressSourceOptions {
    readonly kind: 'express';
}

export interface FastifySourceOptions {
    readonly root: string;
    readonly entry: string;
    readonly operations: readonly {
        readonly id: string;
        readonly path: string;
        readonly method?: DiscoveryMethod;
    }[];
}

export interface FastifySourceConfig extends FastifySourceOptions {
    readonly kind: 'fastify';
}

export interface FiberSourceOptions {
    readonly root: string;
    readonly analyzer?: string;
    readonly operations: readonly {
        readonly id: string;
        readonly path: string;
        readonly method?: DiscoveryMethod;
    }[];
}

export interface FiberSourceConfig extends FiberSourceOptions {
    readonly kind: 'fiber';
}

export interface GinSourceOptions {
    readonly root: string;
    readonly analyzer?: string;
    readonly operations: readonly {
        readonly id: string;
        readonly path: string;
        readonly method?: DiscoveryMethod;
    }[];
}

export interface GinSourceConfig extends GinSourceOptions {
    readonly kind: 'gin';
}
```
