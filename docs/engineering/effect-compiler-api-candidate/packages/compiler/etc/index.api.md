# Public API: @tinfra/compiler

<!-- Changes require maintainer review. -->

## dist/documents/errors.d.ts

```text
export declare class DocumentError extends Error {
    constructor(cause: unknown);
}
```

## dist/documents/index.d.ts

```text
export { Documents, pointer, record } from './load.js';
export type { Document } from './load.js';
export type { DocumentSession } from './model.js';
export { DocumentError } from './errors.js';
export { DocumentService } from './service.js';
export { DocumentLive } from './layer.js';
```

## dist/documents/layer.d.ts

```text
import { Layer } from 'effect';
import { DocumentService } from './service.js';
export declare const DocumentLive: Layer.Layer<DocumentService, never, never>;
```

## dist/documents/load.d.ts

```text
import type { JsonValue, PortableSource } from '@tinfra/contracts';
export type Document = {
    readonly id: string;
    readonly path: string;
    readonly value: JsonValue;
};
export declare function record(value: unknown, where: string): Record<string, unknown>;
export declare function pointer(value: unknown, fragment: string): unknown;
export declare class Documents {
    private readonly roots;
    private readonly cache;
    private readonly hashes;
    private constructor();
    static create(roots: readonly string[]): Promise<Documents>;
    load(path: string): Promise<Document>;
    reference(from: Document, reference: string): Promise<{
        document: Document;
        fragment: string;
        value: unknown;
    }>;
    sources(): readonly PortableSource[];
}
```

## dist/documents/model.d.ts

```text
import type { PortableSource } from '@tinfra/contracts';
import type { Document } from './load.js';
export interface DocumentSession {
    readonly load: (path: string) => Promise<Document>;
    readonly reference: (from: Document, reference: string) => Promise<{
        readonly document: Document;
        readonly fragment: string;
        readonly value: unknown;
    }>;
    readonly sources: () => readonly PortableSource[];
}
```

## dist/documents/service.d.ts

```text
import { Context } from 'effect';
import type { Effect } from 'effect';
import type { DocumentError } from './errors.js';
import type { DocumentSession } from './model.js';
declare const DocumentService_base: Context.ServiceClass<DocumentService, "@tinfra/compiler/DocumentService", {
    readonly open: (roots: readonly string[]) => Effect.Effect<DocumentSession, DocumentError>;
}>;
export declare class DocumentService extends DocumentService_base {
}
export {};
```

## dist/generation/http/artifacts.d.ts

```text
import type { PortableHttpContract } from '@tinfra/contracts';
export declare function checkGenerated(contract: PortableHttpContract, directory: string): Promise<readonly string[]>;
export declare function writeGenerated(contract: PortableHttpContract, directory: string): Promise<void>;
```

## dist/generation/http/errors.d.ts

```text
export declare class HttpGenerationError extends Error {
    constructor(cause: unknown);
}
```

## dist/generation/http/generate.d.ts

```text
import type { PortableHttpContract } from '@tinfra/contracts';
export interface GeneratedArtifacts {
    readonly files: Readonly<Record<string, string>>;
}
export declare function generateClient(input: PortableHttpContract): Promise<GeneratedArtifacts>;
```

## dist/generation/http/index.d.ts

```text
export { generateClient } from './generate.js';
export type { GeneratedArtifacts } from './generate.js';
export { httpGenerator } from './plugin.js';
export { HttpGenerationError } from './errors.js';
export { checkGenerated, writeGenerated } from './artifacts.js';
```

## dist/generation/http/plugin.d.ts

```text
import { Effect } from 'effect';
import type { PortableHttpContract } from '@tinfra/contracts';
import { HttpGenerationError } from './errors.js';
export declare const httpGenerator: {
    id: string;
    version: string;
    generate: (contract: PortableHttpContract) => Effect.Effect<import("./generate.js").GeneratedArtifacts, HttpGenerationError, never>;
};
```

## dist/importers/openapi/errors.d.ts

```text
export declare class OpenApiImportError extends Error {
    constructor(cause: unknown);
}
```

## dist/importers/openapi/import.d.ts

```text
import type { PortableHttpContract } from '@tinfra/contracts';
import { type DocumentSession } from '../../documents/index.js';
export interface OpenApiImportOptions {
    readonly roots: readonly string[];
}
export declare function importOpenApi(path: string, options: OpenApiImportOptions): Promise<PortableHttpContract>;
export declare function importDocuments(path: string, documents: DocumentSession): Promise<PortableHttpContract>;
```

## dist/importers/openapi/index.d.ts

```text
export { importOpenApi } from './import.js';
export type { OpenApiImportOptions } from './import.js';
export { openApiImporter } from './plugin.js';
export { OpenApiImportError } from './errors.js';
```

## dist/importers/openapi/plugin.d.ts

```text
import { Effect } from 'effect';
import { DocumentService } from '../../documents/index.js';
import { type OpenApiImportOptions } from './import.js';
import { OpenApiImportError } from './errors.js';
export declare const openApiImporter: {
    id: string;
    version: string;
    sourceFormat: string;
    requiredCapabilities: string[];
    load: (options: OpenApiImportOptions & {
        readonly path: string;
    }) => Effect.Effect<{
        contract: import("@tinfra/contracts").PortableHttpContract;
        diagnostics: never[];
    }, import("../../documents/index.js").DocumentError | OpenApiImportError, DocumentService>;
};
```

## dist/index.d.ts

```text
export { importOpenApi } from './importers/openapi/index.js';
export type { OpenApiImportOptions } from './importers/openapi/index.js';
export { checkGenerated, generateClient, writeGenerated } from './generation/http/index.js';
export type { GeneratedArtifacts } from './generation/http/index.js';
```
