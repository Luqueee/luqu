# Public API: @luqu/discovery-ts

<!-- Changes require maintainer review. -->

## Exports

```text
export type { ExpressSourceOptions } from './frameworks/index.js';

export type { FastifySourceOptions } from './frameworks/index.js';

export declare class ExpressSourceError extends Error {
    readonly code: string;
    readonly name = "ExpressSourceError";
    constructor(code: string, message: string, options?: ErrorOptions);
}

export declare const expressSourceImporter: {
    id: string;
    version: string;
    sourceFormat: string;
    requiredCapabilities: string[];
    load: (options: ExpressSourceOptions) => Promise<{
        contract: PortableHttpContract;
        diagnostics: never[];
    }>;
};

export declare const expressSourceAdapter: import("@luqu/discovery").SourceAdapter<PortableHttpContract>;

export declare class FastifySourceError extends Error {
    readonly code: string;
    readonly name = "FastifySourceError";
    constructor(code: string, message: string, options?: ErrorOptions);
}

export declare const fastifySourceImporter: {
    id: string;
    version: string;
    sourceFormat: string;
    requiredCapabilities: string[];
    load: (options: FastifySourceOptions) => Promise<{
        contract: PortableHttpContract;
        diagnostics: never[];
    }>;
};

export declare const fastifySourceAdapter: import("@luqu/discovery").SourceAdapter<PortableHttpContract>;

/** Static evidence for the verified Next.js App Router subset. */
export declare function nextAppRouter(): WebDiscoveryAdapter & FrontendAdapter;

/** Static evidence for the verified React Router Framework subset. */
export declare function reactRouterFramework(): WebDiscoveryAdapter & FrontendAdapter;
```
