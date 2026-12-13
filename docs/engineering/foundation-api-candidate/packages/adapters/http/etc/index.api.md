# Public API: @tinfra/http

<!-- Changes require maintainer review. -->

## dist/client.d.ts

```text
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { HttpContract } from '@tinfra/contracts';
export interface HttpClientOptions<TContract extends HttpContract = HttpContract> {
    readonly baseUrl: string;
    readonly contract?: TContract;
    readonly fetch?: typeof globalThis.fetch;
}
export interface HttpRequestOptions {
    readonly signal?: AbortSignal;
}
type ParamsInput<TOperation> = TOperation extends {
    readonly params: infer TSchema extends StandardSchemaV1;
} ? StandardSchemaV1.InferInput<TSchema> : never;
type OperationOutput<TOperation> = TOperation extends {
    readonly response: infer TSchema extends StandardSchemaV1;
} ? StandardSchemaV1.InferOutput<TSchema> : never;
type OperationArguments<TOperation> = [TOperation] extends [{
    readonly params: StandardSchemaV1;
}] ? [input: ParamsInput<TOperation>, options?: HttpRequestOptions] : 'params' extends keyof TOperation ? [TOperation] extends [{
    readonly params?: never;
}] ? [options?: HttpRequestOptions] : [input: never] : [options?: HttpRequestOptions];
export interface HttpClient<TContract extends HttpContract = HttpContract> {
    readonly get: (path: string, options?: HttpRequestOptions) => Promise<Response>;
    readonly call: <TKey extends keyof TContract & string>(name: TKey, ...args: OperationArguments<TContract[TKey]>) => Promise<OperationOutput<TContract[TKey]>>;
}
export declare function createHttpClient<const TContract extends HttpContract = Record<string, never>>(options: HttpClientOptions<TContract>): HttpClient<TContract>;
export {};
```

## dist/errors.d.ts

```text
import type { StandardSchemaV1 } from '@standard-schema/spec';
export declare class HttpValidationError extends Error {
    readonly phase: 'request' | 'response';
    readonly issues: readonly StandardSchemaV1.Issue[];
    constructor(phase: 'request' | 'response', issues: readonly StandardSchemaV1.Issue[]);
}
export declare class HttpStatusError extends Error {
    readonly response: Response;
    constructor(response: Response);
}
export declare class HttpResponseParseError extends Error {
    readonly response: Response;
    constructor(response: Response, cause: unknown);
}
```

## dist/http.d.ts

```text
import { defineHttpContract } from '@tinfra/contracts';
import { createHttpClient } from './client.js';
export declare const http: {
    readonly client: typeof createHttpClient;
    readonly define: typeof defineHttpContract;
};
```

## dist/index.d.ts

```text
export { createHttpClient, type HttpClient, type HttpClientOptions, type HttpRequestOptions, } from './client.js';
export { HttpResponseParseError, HttpStatusError, HttpValidationError } from './errors.js';
export { http } from './http.js';
```
