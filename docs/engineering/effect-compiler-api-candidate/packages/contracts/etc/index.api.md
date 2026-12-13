# Public API: @tinfra/contracts

<!-- Changes require maintainer review. -->

## dist/http/define.d.ts

```text
import type { StandardSchemaV1 } from '@standard-schema/spec';
export type GetOperation<TParams extends StandardSchemaV1 | undefined = undefined, TResponse extends StandardSchemaV1 = StandardSchemaV1> = {
    readonly method: 'GET';
    readonly path: string;
    readonly response: TResponse;
    readonly responses?: Readonly<Record<number, StandardSchemaV1 | undefined>>;
} & (TParams extends StandardSchemaV1 ? {
    readonly params: TParams;
} : {
    readonly params?: never;
});
export type HttpContract = Readonly<Record<string, GetOperation<StandardSchemaV1 | undefined>>>;
export declare function defineHttpContract<const TContract extends HttpContract>(contract: TContract): TContract;
```

## dist/http/index.d.ts

```text
export { defineHttpContract } from './define.js';
export type { GetOperation, HttpContract } from './define.js';
export type { PortableHttpContract, PortableHttpOperation, PortableHttpParameter, PortableHttpResponse, } from './model.js';
```

## dist/http/model.d.ts

```text
import type { PortableContract } from '../portable/index.js';
import type { PortableSchema } from '../json-schema/index.js';
export interface PortableHttpParameter {
    readonly name: string;
    readonly in: 'path';
    readonly required: true;
    readonly schema: string;
}
export interface PortableHttpResponse {
    readonly status: number;
    readonly schema?: string;
}
export interface PortableHttpOperation {
    readonly id: string;
    readonly method: 'GET';
    readonly path: string;
    readonly parameters: readonly PortableHttpParameter[];
    readonly responses: readonly PortableHttpResponse[];
    readonly source: string;
    readonly pointer: string;
}
export interface PortableHttpContract extends PortableContract<'http'> {
    readonly version: 1;
    readonly schemas: readonly PortableSchema[];
    readonly operations: readonly PortableHttpOperation[];
}
```

## dist/index.d.ts

```text
export { defineHttpContract } from './http/index.js';
export type { GetOperation, HttpContract } from './http/index.js';
export type { PortableHttpContract, PortableHttpOperation, PortableHttpParameter, PortableHttpResponse, } from './http/index.js';
export type { JsonValue, PortableSchema } from './json-schema/index.js';
export type { PortableContract, PortableSource } from './portable/index.js';
```

## dist/json-schema/index.d.ts

```text
export type { JsonValue, PortableSchema } from './model.js';
```

## dist/json-schema/model.d.ts

```text
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | {
    readonly [key: string]: JsonValue;
};
export interface PortableSchema {
    readonly id: string;
    readonly source: string;
    readonly pointer: string;
    readonly schema: JsonValue;
}
```

## dist/portable/index.d.ts

```text
export type { PortableContract, PortableSource } from './model.js';
```

## dist/portable/model.d.ts

```text
export interface PortableSource {
    readonly id: string;
    readonly sha256: string;
}
export interface PortableContract<TProtocol extends string = string> {
    readonly version: number;
    readonly protocol: TProtocol;
    readonly sources: readonly PortableSource[];
}
```
