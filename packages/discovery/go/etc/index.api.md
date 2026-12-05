# Public API: @luqu/discovery-go

<!-- Changes require maintainer review. -->

## Exports

```text
export type { FiberSourceConfig } from './fiber/index.js';

export type { FiberSourceOptions } from './fiber/index.js';

export type { GinSourceConfig } from './gin/index.js';

export type { GinSourceOptions } from './gin/index.js';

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
    load: (options: FiberSourceOptions) => Promise<{
        contract: PortableHttpContract;
        diagnostics: never[];
    }>;
};

export declare const fiberSourceAdapter: import("@luqu/discovery").SourceAdapter<PortableHttpContract>;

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
    load: (options: GinSourceOptions) => Promise<{
        contract: PortableHttpContract;
        diagnostics: never[];
    }>;
};

export declare const ginSourceAdapter: import("@luqu/discovery").SourceAdapter<PortableHttpContract>;

/** Resolve the installed platform helper, or use an explicit absolute executable path. */
export declare function resolveGoAnalyzer(analyzer?: string): string;
```
