# Public API: @tinfra/http

<!-- Changes require maintainer review. -->

## dist/client/client.d.ts

```text
import type { HttpContract } from '@tinfra/contracts';
import type { HttpClient, HttpClientOptions } from './types.js';
export type { HttpClient, HttpClientOptions, HttpRequestOptions, HttpOperationResult, HttpRawResult, } from './types.js';
export declare function createHttpClient<const TContract extends HttpContract = Record<string, never>>(options: HttpClientOptions<TContract>): HttpClient<TContract>;
```

## dist/client/errors.d.ts

```text
export declare class HttpStatusError extends Error {
    readonly response: Response;
    readonly data: unknown;
    constructor(response: Response, data?: unknown);
}
```

## dist/client/http.d.ts

```text
import { defineHttpContract } from '@tinfra/contracts';
import { createHttpClient } from './client.js';
export declare const http: {
    readonly client: typeof createHttpClient;
    readonly define: typeof defineHttpContract;
};
```

## dist/client/index.d.ts

```text
export { createHttpClient } from './client.js';
export type { HttpClient, HttpClientOptions, HttpOperationResult, HttpRawResult, HttpRequestOptions, } from './client.js';
export { HttpStatusError } from './errors.js';
export { http } from './http.js';
```

## dist/client/types.d.ts

```text
import type { StandardSchemaV1 } from '@standard-schema/spec';
import type { HttpContract, HttpInput } from '@tinfra/contracts';
import type { HttpStatusError } from './errors.js';
import type { HttpResponseParseError } from '../response/index.js';
import type { HttpValidationError } from '../validation/index.js';
export interface HttpClientOptions<TContract extends HttpContract = HttpContract> {
    readonly baseUrl: string;
    readonly contract?: TContract;
    readonly fetch?: typeof globalThis.fetch;
    readonly credentials?: {
        readonly type: 'bearer';
        readonly token: string;
    } | {
        readonly type: 'api-key';
        readonly name: string;
        readonly value: string;
        readonly in: 'header';
    };
}
export interface HttpRequestOptions {
    readonly signal?: AbortSignal;
    readonly validateRequest?: boolean;
}
type ParamsInput<TOperation> = TOperation extends {
    readonly params: infer TSchema extends StandardSchemaV1;
} ? StandardSchemaV1.InferInput<TSchema> : never;
export type OperationOutput<TOperation> = TOperation extends {
    readonly responses: infer TResponses;
} ? {
    [TStatus in keyof TResponses]: StatusNumber<TStatus> extends infer N extends number ? `${N}` extends `2${string}` ? SchemaOutput<TResponses[TStatus]> : never : never;
}[keyof TResponses] : TOperation extends {
    readonly response: infer TSchema extends StandardSchemaV1;
} ? StandardSchemaV1.InferOutput<TSchema> : never;
type LocationInput<TInput> = {
    readonly [K in keyof TInput as TInput[K] extends StandardSchemaV1 ? undefined extends StandardSchemaV1.InferInput<TInput[K]> ? never : K : never]: TInput[K] extends StandardSchemaV1 ? StandardSchemaV1.InferInput<TInput[K]> : never;
} & {
    readonly [K in keyof TInput as TInput[K] extends StandardSchemaV1 ? undefined extends StandardSchemaV1.InferInput<TInput[K]> ? K : never : never]?: TInput[K] extends StandardSchemaV1 ? StandardSchemaV1.InferInput<TInput[K]> : never;
};
export type OperationArguments<TOperation> = HttpContract[string] extends TOperation ? [input: never] : [TOperation] extends [{
    readonly params: StandardSchemaV1;
}] ? [input: ParamsInput<TOperation>, options?: HttpRequestOptions] : TOperation extends {
    readonly input: infer TInput;
} ? {
    [K in keyof TInput]-?: {} extends Pick<TInput, K> ? K : never;
}[keyof TInput] extends never ? {} extends LocationInput<TInput> ? [input?: LocationInput<TInput>, options?: HttpRequestOptions] : [input: LocationInput<TInput>, options?: HttpRequestOptions] : [input: never] : 'params' extends keyof TOperation ? [TOperation] extends [{
    readonly params?: never;
}] ? [options?: HttpRequestOptions] : [input: never] : [options?: HttpRequestOptions];
type SchemaOutput<TSchema> = TSchema extends StandardSchemaV1 ? StandardSchemaV1.InferOutput<TSchema> : undefined;
type StatusNumber<TStatus> = TStatus extends number ? TStatus : TStatus extends `${infer N extends number}` ? N : never;
type HttpResponseEvidence = {
    /** Declared response bodies are consumed; use body to inspect their captured text. */
    readonly response: Response;
    /** Undefined when no body was read, including a failed or oversized read. */
    readonly body: string | undefined;
};
type StatusResult<TStatus, TSchema> = StatusNumber<TStatus> extends infer N extends number ? `${N}` extends `2${string}` ? {
    readonly ok: true;
    readonly status: N;
    readonly data: SchemaOutput<TSchema>;
} & HttpResponseEvidence : {
    readonly ok: false;
    readonly status: N;
    readonly data: SchemaOutput<TSchema>;
} & HttpResponseEvidence : never;
export type HttpOperationResult<TOperation> = TOperation extends {
    readonly responses: infer TResponses;
} ? {
    [TStatus in keyof TResponses]: StatusResult<TStatus, TResponses[TStatus]>;
}[keyof TResponses] : ({
    readonly ok: true;
    readonly status: number;
    readonly data: OperationOutput<TOperation>;
} | {
    readonly ok: false;
    readonly status: number;
    readonly data: undefined;
}) & HttpResponseEvidence;
export type HttpRawResult = HttpResponseEvidence & {
    readonly requestValidation: 'valid' | 'skipped' | 'not-applicable';
    readonly responseValidation: {
        readonly ok: true;
        readonly data: unknown;
    } | {
        readonly ok: false;
        readonly error: HttpValidationError | HttpResponseParseError | HttpStatusError;
    };
};
export interface HttpClient<TContract extends HttpContract = HttpContract> {
    readonly get: (path: string, options?: HttpRequestOptions) => Promise<Response>;
    readonly call: <TKey extends keyof TContract & string>(name: TKey, ...args: OperationArguments<TContract[TKey]>) => Promise<OperationOutput<TContract[TKey]>>;
    readonly result: <TKey extends keyof TContract & string>(name: TKey, ...args: OperationArguments<TContract[TKey]>) => Promise<HttpOperationResult<TContract[TKey]>>;
    readonly raw: {
        <TKey extends keyof TContract & string>(name: TKey, ...args: OperationArguments<TContract[TKey]>): Promise<HttpRawResult>;
        <TKey extends keyof TContract & string>(name: TContract[TKey] extends {
            readonly input: HttpInput;
        } ? TKey : never, input: {
            path?: unknown;
            query?: unknown;
            headers?: unknown;
            body?: unknown;
        }, options: HttpRequestOptions & {
            readonly validateRequest: false;
        }): Promise<HttpRawResult>;
    };
}
export {};
```

## dist/index.d.ts

```text
export { createHttpClient, type HttpClient, type HttpClientOptions, type HttpOperationResult, type HttpRawResult, type HttpRequestOptions, } from './client/index.js';
export { HttpStatusError } from './client/index.js';
export { HttpResponseParseError } from './response/index.js';
export { HttpValidationError } from './validation/index.js';
export { http } from './client/index.js';
```

## dist/response/errors.d.ts

```text
export declare class HttpResponseParseError extends Error {
    readonly response: Response;
    constructor(response: Response, cause: unknown);
}
```

## dist/response/index.d.ts

```text
export { HttpResponseParseError } from './errors.js';
export { readResponseBody, validateResponseBody } from './validate.js';
```

## dist/response/validate.d.ts

```text
import type { StandardSchemaV1 } from '@standard-schema/spec';
export declare function readResponseBody(response: Response, limited: boolean): Promise<string>;
export declare function validateResponseBody(response: Response, body: string, schema: StandardSchemaV1 | undefined, declared: boolean): Promise<unknown>;
```

## dist/validation/errors.d.ts

```text
import type { StandardSchemaV1 } from '@standard-schema/spec';
export declare class HttpValidationError extends Error {
    readonly phase: 'request' | 'response';
    readonly issues: readonly StandardSchemaV1.Issue[];
    constructor(phase: 'request' | 'response', issues: readonly StandardSchemaV1.Issue[]);
}
```

## dist/validation/index.d.ts

```text
export { HttpValidationError } from './errors.js';
export { validate } from './validate.js';
```

## dist/validation/validate.d.ts

```text
import type { StandardSchemaV1 } from '@standard-schema/spec';
export declare function validate<TSchema extends StandardSchemaV1>(schema: TSchema, value: unknown, phase: 'request' | 'response'): Promise<StandardSchemaV1.InferOutput<TSchema>>;
```
