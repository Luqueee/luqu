# Public API: luqu/sources

<!-- Changes require maintainer review. -->

## Exports

```text
export declare class DescriptorImportError extends Error {
    readonly _tag = "DescriptorImportError";
    constructor(message: string, cause: unknown);
}

export interface DescriptorImportOptions {
    readonly roots: readonly string[];
    readonly methods?: readonly string[];
}

export declare function importDescriptorSet(path: string, options: DescriptorImportOptions): Promise<PortableRpcContract>;

export declare function importOpenApi(path: string, options: OpenApiImportOptions): Promise<import("@luqu/contracts").PortableHttpContract>;

export interface OpenApiImportOptions {
    readonly roots: readonly string[];
}

export declare function defineSourceAdapter<TOptions, TContract>(definition: SourceAdapterDefinition<TOptions, TContract>): SourceAdapter<TContract>;

/** Package managers supported by frontend start plans. */
export type FrontendManager = 'npm' | 'pnpm' | 'bun' | 'yarn';

/** A limitation or conflict discovered while inspecting or planning a frontend. */
export interface FrontendDiagnostic {
    readonly code: string;
    readonly message: string;
    readonly source?: string;
}

/** Inspection facts with their source; these do not select or execute anything. */
export interface FrontendEvidence {
    readonly managers: readonly {
        readonly name: FrontendManager;
        readonly source: string;
    }[];
    readonly scripts: readonly {
        readonly name: string;
        readonly source: string;
        readonly fixedPort?: number;
    }[];
    readonly diagnostics: readonly FrontendDiagnostic[];
}

/** Data for an explicitly authorized service start, not a running process. */
export interface StartPlan {
    /** Executable and arguments, without a shell command string. */
    readonly command: readonly string[];
    readonly cwd: string;
    /** Environment overrides passed to the selected script. */
    readonly env: Readonly<Record<string, string>>;
    readonly port: {
        readonly kind: 'fixed';
        readonly value: number;
    };
    readonly readiness: {
        readonly type: 'http' | 'tcp';
        readonly path?: string;
    };
    readonly diagnostics: readonly FrontendDiagnostic[];
}

/** A start plan or the diagnostics preventing a plan. */
export type StartPlanResult = {
    readonly ok: true;
    readonly plan: StartPlan;
} | {
    readonly ok: false;
    readonly diagnostics: readonly FrontendDiagnostic[];
};

/** Explicit frontend planning capability, independent of process lifecycle. */
export interface FrontendAdapter {
    readonly id: string;
    readonly planStart: (input: {
        readonly projectRoot: string;
        readonly evidence: FrontendEvidence;
        readonly manager: FrontendManager;
        readonly script: string;
        /** Application port explicitly confirmed by the caller when inspection cannot prove it. */
        readonly fixedPort?: number;
    }) => StartPlanResult;
}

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
    /** Optional generation dependencies by stable generator identity (for example `source:api`). */
    readonly dependsOn?: readonly string[];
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
    /** Optional generation dependencies by stable generator identity (for example `source:api`). */
    readonly dependsOn?: readonly string[];
    /** Validates and normalises the raw source; throws with an actionable message. */
    readonly decode: (source: unknown) => TOptions;
    readonly discover: (options: TOptions, context: SourceContext) => Promise<ImportResult<TContract>>;
    readonly fingerprint: (options: TOptions, context: SourceContext) => Promise<string | undefined>;
}

export type WebDiscoveryLevel = 'N0' | 'N1';

/** JSON-compatible evidence, independent of any framework or browser. */
export type WebEvidenceValue = null | boolean | number | string | readonly WebEvidenceValue[] | {
    readonly [key: string]: WebEvidenceValue;
};

export interface WebEvidence {
    /** Facts with the same kind and subject describe the same thing. */
    readonly kind: string;
    readonly subject: string;
    readonly value: WebEvidenceValue;
    readonly provenance: {
        readonly kind: 'static' | 'observed';
        readonly source: string;
    };
}

export interface WebDiscoveryDiagnostic {
    readonly code: string;
    readonly message: string;
    readonly source?: string;
}

/** Bounded project access compatible with Kit's ProjectFiles value. */
export interface ProjectFilesPort {
    /** Listed project-relative paths using `/` separators. */
    readonly paths: readonly string[];
    /** Omitted or truncated paths, with the reason they were omitted. */
    skipped(): readonly string[];
    /** Text for a listed path only, or undefined when unavailable. */
    read(path: string): Promise<string | undefined>;
    /** Read one complete installed package manifest within the provider's bounds, or undefined. */
    readInstalledManifest?(packageName: string): Promise<string | undefined>;
}

/**
 * Optional bounded local-project access. When supplied, detectors must read only through this port.
 */
export interface WebDiscoveryContext {
    readonly cwd: string;
    readonly signal: AbortSignal;
    readonly files?: ProjectFilesPort;
}

export interface WebDiscoveryAdapter {
    /** Stable adapter identity, unique within a resolver call. */
    readonly id: string;
    readonly level: WebDiscoveryLevel;
    /** A non-match never invokes discovery or fingerprinting. */
    readonly detect: (context: WebDiscoveryContext) => Promise<{
        readonly matched: boolean;
        readonly diagnostics: readonly WebDiscoveryDiagnostic[];
    }>;
    readonly discover: (context: WebDiscoveryContext) => Promise<{
        readonly evidence: readonly WebEvidence[];
        readonly diagnostics: readonly WebDiscoveryDiagnostic[];
    }>;
    /** Complete N1 digest including detection inputs and adapter version; absent disables caching. */
    readonly fingerprint?: (context: WebDiscoveryContext) => Promise<string | undefined>;
}

export interface WebEvidenceConflict {
    readonly kind: string;
    readonly subject: string;
    readonly evidence: readonly WebEvidence[];
}

export interface WebDiscoveryResult {
    readonly level: WebDiscoveryLevel | undefined;
    readonly evidence: readonly WebEvidence[];
    readonly diagnostics: readonly WebDiscoveryDiagnostic[];
    readonly conflicts: readonly WebEvidenceConflict[];
    /** Matched N1 adapters only; undefined fingerprints disable caching for that adapter. */
    readonly fingerprints: readonly {
        readonly adapter: string;
        readonly fingerprint: string | undefined;
    }[];
}

/** Resolve explicitly supplied capabilities; it never caches or promotes facts to declarations. */
export declare function resolveWebDiscovery(adapters: readonly WebDiscoveryAdapter[], options: WebDiscoveryContext & {
    readonly levelCap: WebDiscoveryLevel;
}): Promise<WebDiscoveryResult>;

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

/** Where an Express service is read from; the single operation is the one to import. */
export interface ExpressSourceOptions {
    readonly root: string;
    readonly entry: string;
    readonly operation: OperationSelection;
}

export interface FastifySourceOptions {
    readonly root: string;
    readonly entry: string;
    readonly operations: readonly OperationSelection[];
}

/** What the Go analyzer needs; Fiber and Gin read the same shape. */
export interface GoSourceOptions {
    readonly root: string;
    readonly analyzer?: string;
    readonly operations: readonly OperationSelection[];
}

export type FiberSourceOptions = GoSourceOptions;

export type GinSourceOptions = GoSourceOptions;

export declare class ExpressSourceError extends Error {
    readonly code: string;
    readonly name = "ExpressSourceError";
    constructor(code: string, message: string, options?: ErrorOptions);
}

export declare const expressSourceImporter: ContractImporter<ExpressSourceOptions, Promise<ImportResult<PortableHttpContract>>>;

export declare const expressSourceAdapter: SourceAdapter<PortableHttpContract>;

export declare const fastifySourceImporter: ContractImporter<FastifySourceOptions, Promise<ImportResult<PortableHttpContract>>>;

export declare const fastifySourceAdapter: SourceAdapter<PortableHttpContract>;

export declare class FastifySourceError extends Error {
    readonly code: string;
    readonly name = "FastifySourceError";
    constructor(code: string, message: string, options?: ErrorOptions);
}

/** Static evidence for the verified Next.js App Router subset. */
export declare function nextAppRouter(): WebDiscoveryAdapter & FrontendAdapter;

export declare function reactRouterFramework(): WebDiscoveryAdapter & FrontendAdapter;

export declare class FiberSourceError extends Error {
    readonly code: string;
    readonly name = "FiberSourceError";
    constructor(code: string, message: string, options?: ErrorOptions);
}

export declare const fiberSourceImporter: {
    id: string;
    version: string;
    sourceFormat: string;
    requiredCapabilities: string[];
    load: (options: import("../helper/index.js").GoSourceOptions) => Promise<{
        contract: PortableHttpContract;
        diagnostics: never[];
    }>;
};

export declare const fiberSourceAdapter: import("../../index.js").SourceAdapter<PortableHttpContract>;

export declare class GinSourceError extends Error {
    readonly code: string;
    readonly name = "GinSourceError";
    constructor(code: string, message: string, options?: ErrorOptions);
}

export declare const ginSourceImporter: {
    id: string;
    version: string;
    sourceFormat: string;
    requiredCapabilities: string[];
    load: (options: import("../helper/index.js").GoSourceOptions) => Promise<{
        contract: PortableHttpContract;
        diagnostics: never[];
    }>;
};

export declare const ginSourceAdapter: import("../../index.js").SourceAdapter<PortableHttpContract>;

/** Resolve the installed platform helper, or use an explicit absolute executable path. */
export declare function resolveGoAnalyzer(analyzer?: string): string;
```
