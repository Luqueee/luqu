# Public API: @luqu/compiler

<!-- Changes require maintainer review. -->

## Exports

```text
export { checkGenerated } from '@luqu/codegen';

export { generateClient } from '@luqu/codegen';

export type { GeneratedArtifacts } from '@luqu/codegen';

export { writeGenerated } from '@luqu/codegen';

export declare class DescriptorImportError extends Error {
    readonly _tag = "DescriptorImportError";
    constructor(message: string, cause: unknown);
}

export interface DescriptorImportOptions {
    readonly roots: readonly string[];
    readonly methods?: readonly string[];
}

export declare function importDescriptorSet(path: string, options: DescriptorImportOptions): Promise<PortableRpcContract>;

export interface OpenApiImportOptions {
    readonly roots: readonly string[];
}

export declare function importOpenApi(path: string, options: OpenApiImportOptions): Promise<PortableHttpContract>;
```
