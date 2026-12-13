# Public API: @tinfra/contracts

<!-- Changes require maintainer review. -->

## dist/http.d.ts

```text
import type { StandardSchemaV1 } from '@standard-schema/spec';
export type GetOperation<TParams extends StandardSchemaV1 | undefined = undefined, TResponse extends StandardSchemaV1 = StandardSchemaV1> = {
    readonly method: 'GET';
    readonly path: string;
    readonly response: TResponse;
} & (TParams extends StandardSchemaV1 ? {
    readonly params: TParams;
} : {
    readonly params?: never;
});
export type HttpContract = Readonly<Record<string, GetOperation<StandardSchemaV1 | undefined>>>;
export declare function defineHttpContract<const TContract extends HttpContract>(contract: TContract): TContract;
```

## dist/index.d.ts

```text
export { defineHttpContract } from './http.js';
export type { GetOperation, HttpContract } from './http.js';
```
