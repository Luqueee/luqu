# Public API: @luqu/contracts

<!-- Changes require maintainer review. -->

## Exports

```text
export declare function assembleHttpContract(input: {
    readonly sources: readonly {
        readonly file: string;
        readonly sha256: string;
    }[];
    readonly operations: readonly DiscoveredOperation[];
}): PortableHttpContract;

export interface DiscoveredSchema {
    readonly file: string;
    readonly pointer: string;
    readonly schema: JsonValue;
}

export interface DiscoveredParameter extends DiscoveredSchema {
    readonly name: string;
    readonly in: 'path' | 'query' | 'header';
    readonly required: boolean;
    readonly style?: 'form';
    readonly explode?: true;
}

export interface DiscoveredOperation {
    readonly id: string;
    readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    readonly path: string;
    readonly file: string;
    readonly pointer: string;
    readonly parameters: readonly DiscoveredParameter[];
    readonly body?: DiscoveredSchema;
    readonly responses: readonly (DiscoveredSchema & {
        readonly status: number;
    })[];
}

export declare class ContractAssemblyError extends Error {
    readonly operation: string | undefined;
    readonly name = "ContractAssemblyError";
    constructor(message: string, operation: string | undefined);
}

export interface HttpOperationRules {
    /**
     * ADR 0006 rules (default): response statuses 200 to 599 and no request body on DELETE.
     * `false` accepts what importers may emit: statuses 100 to 599 and DELETE bodies.
     */
    readonly strict?: boolean;
}

/** Check the invariants every portable HTTP operation must hold, whoever produced it. */
export declare function validateHttpOperations(operations: readonly PortableHttpOperation[], { strict }?: HttpOperationRules): void;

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

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface HttpInput {
    readonly path?: StandardSchemaV1;
    readonly query?: StandardSchemaV1;
    readonly headers?: StandardSchemaV1;
    readonly body?: StandardSchemaV1;
}

export type HttpOperation = {
    readonly method: HttpMethod;
    readonly path: string;
} & ({
    readonly response: StandardSchemaV1;
    readonly responses?: Readonly<Record<number, StandardSchemaV1 | undefined>>;
} | {
    readonly response?: StandardSchemaV1 | undefined;
    readonly responses: Readonly<Record<number, StandardSchemaV1 | undefined>>;
}) & ({
    readonly params?: StandardSchemaV1;
    readonly input?: never;
} | {
    readonly input: HttpInput;
    readonly params?: never;
});

export type HttpContract = Readonly<Record<string, HttpOperation>>;

export declare function defineHttpContract<const TContract extends HttpContract>(contract: TContract): TContract;

export interface PortableHttpParameter {
    readonly name: string;
    readonly in: 'path' | 'query' | 'header';
    readonly required: boolean;
    readonly schema: string;
    readonly style?: 'form';
    readonly explode?: true;
}

export interface PortableHttpResponse {
    readonly status: number;
    readonly schema?: string;
}

export interface PortableHttpOperation {
    readonly id: string;
    readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    readonly path: string;
    readonly parameters: readonly PortableHttpParameter[];
    readonly responses: readonly PortableHttpResponse[];
    readonly requestBody?: {
        readonly required: boolean;
        readonly schema: string;
    };
    readonly source: string;
    readonly pointer: string;
}

export interface PortableHttpContract extends PortableContract<'http'> {
    readonly version: 1;
    readonly schemas: readonly PortableSchema[];
    readonly operations: readonly PortableHttpOperation[];
}

export interface SchemaBundle {
    readonly schema: {
        readonly $defs: Readonly<Record<string, JsonValue>>;
    };
    readonly names: ReadonlyMap<string, string>;
}

export declare const jsonSchemaCodec: {
    bundleSchemas: typeof bundleSchemas;
    listKeys: Readonly<Record<string, true>>;
    mapKeys: Readonly<Record<string, true>>;
    scalarKeys: Readonly<Record<string, true>>;
    schemaKeys: Readonly<Record<string, true>>;
};

export type JsonValue = null | boolean | number | string | readonly JsonValue[] | {
    readonly [key: string]: JsonValue;
};

export interface PortableSchema {
    readonly id: string;
    readonly source: string;
    readonly pointer: string;
    readonly schema: JsonValue;
}

export interface PortableSource {
    readonly id: string;
    readonly sha256: string;
}

export interface PortableContract<TProtocol extends string = string> {
    readonly version: number;
    readonly protocol: TProtocol;
    readonly sources: readonly PortableSource[];
}

export type RpcScalarType = 'double' | 'float' | 'int64' | 'uint64' | 'int32' | 'fixed64' | 'fixed32' | 'bool' | 'string' | 'bytes' | 'uint32' | 'sfixed32' | 'sfixed64' | 'sint32' | 'sint64';

export interface PortableRpcField {
    readonly name: string;
    readonly jsonName: string;
    readonly number: number;
    readonly type: {
        readonly kind: 'scalar';
        readonly scalar: RpcScalarType;
    } | {
        readonly kind: 'message' | 'enum';
        readonly name: string;
    };
    readonly cardinality: 'optional' | 'required' | 'repeated';
    readonly presence: 'implicit' | 'explicit';
    readonly proto3Optional: boolean;
    readonly oneof?: string;
    readonly packed?: boolean;
    readonly defaultValue?: string;
}

export interface PortableRpcMessage {
    readonly name: string;
    readonly file: string;
    readonly syntax: 'proto2' | 'proto3';
    readonly fields: readonly PortableRpcField[];
    readonly oneofs: readonly string[];
    readonly reservedNames: readonly string[];
    readonly reservedRanges: readonly {
        readonly start: number;
        readonly endExclusive: number;
    }[];
    readonly mapEntry: boolean;
}

export interface PortableRpcEnumValue {
    readonly name: string;
    readonly number: number;
}

export interface PortableRpcEnum {
    readonly name: string;
    readonly syntax: 'proto2' | 'proto3';
    readonly file: string;
    readonly allowAlias?: boolean;
    readonly reservedNames: readonly string[];
    readonly reservedRanges: readonly {
        readonly start: number;
        readonly endInclusive: number;
    }[];
    readonly values: readonly PortableRpcEnumValue[];
}

export interface PortableRpcMethod {
    readonly name: string;
    readonly file: string;
    readonly fullName: string;
    readonly input: string;
    readonly output: string;
    readonly kind: 'unary' | 'client-streaming' | 'server-streaming' | 'bidirectional-streaming';
}

export interface PortableRpcService {
    readonly name: string;
    readonly file: string;
    readonly methods: readonly PortableRpcMethod[];
}

export interface PortableRpcFile {
    readonly name: string;
    readonly package: string;
    readonly goPackage?: string;
    readonly syntax: 'proto2' | 'proto3';
    readonly dependencies: readonly string[];
    readonly publicDependencies: readonly number[];
    readonly weakDependencies: readonly number[];
    readonly optionDependencies: readonly string[];
}

export interface PortableRpcContract extends PortableContract<'grpc'> {
    readonly version: 1;
    readonly files: readonly PortableRpcFile[];
    readonly services: readonly PortableRpcService[];
    readonly messages: readonly PortableRpcMessage[];
    readonly enums: readonly PortableRpcEnum[];
}

export type WebContract = typeof webContract.Type;

/** Validate an external portable web contract, rejecting unknown properties. */
export declare function decodeWebContract(value: unknown): WebContract;
```

## Referenced, not exported

```text
export declare function bundleSchemas(schemas: readonly PortableSchema[]): SchemaBundle;

declare const webContract: Schema.Struct<{
    readonly version: Schema.Literal<1>;
    readonly protocol: Schema.Literal<"web">;
    readonly pages: Schema.$Array<Schema.Struct<{
        readonly id: Schema.NonEmptyString;
        readonly path: Schema.NonEmptyString;
        readonly route: Schema.optionalKey<Schema.Struct<{
            readonly pattern: Schema.NonEmptyString;
            readonly parameters: Schema.$Array<Schema.NonEmptyString>;
        }>>;
        readonly provenance: Schema.Struct<{
            readonly kind: Schema.Literals<readonly ["declared", "static", "observed"]>;
            readonly source: Schema.NonEmptyString;
        }>;
        readonly elements: Schema.$Array<Schema.Union<readonly [Schema.Struct<{
            readonly id: Schema.NonEmptyString;
            readonly provenance: Schema.Struct<{
                readonly kind: Schema.Literals<readonly ["declared", "static", "observed"]>;
                readonly source: Schema.NonEmptyString;
            }>;
            readonly locator: Schema.Union<readonly [Schema.Struct<{
                readonly by: Schema.Literal<"role">;
                readonly role: Schema.NonEmptyString;
                readonly name: Schema.optionalKey<Schema.String>;
                readonly exact: Schema.optionalKey<Schema.Boolean>;
            }>, Schema.Struct<{
                readonly by: Schema.Literal<"label">;
                readonly label: Schema.NonEmptyString;
            }>, Schema.Struct<{
                readonly by: Schema.Literal<"testId">;
                readonly id: Schema.NonEmptyString;
            }>, Schema.Struct<{
                readonly by: Schema.Literal<"text">;
                readonly text: Schema.NonEmptyString;
            }>]>;
        }>, Schema.Struct<{
            readonly id: Schema.NonEmptyString;
            readonly provenance: Schema.Struct<{
                readonly kind: Schema.Literals<readonly ["declared", "static", "observed"]>;
                readonly source: Schema.NonEmptyString;
            }>;
            readonly opaque: Schema.NonEmptyString;
        }>]>>;
    }>>;
    readonly routeEvidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly subject: Schema.NonEmptyString;
        readonly route: Schema.Struct<{
            readonly pattern: Schema.NonEmptyString;
            readonly parameters: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly file: Schema.optionalKey<Schema.NonEmptyString>;
        readonly provenance: Schema.Struct<{
            readonly kind: Schema.Literals<readonly ["static", "observed"]>;
            readonly source: Schema.NonEmptyString;
        }>;
    }>>>;
    readonly routeAssociations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly pageId: Schema.NonEmptyString;
        readonly subject: Schema.NonEmptyString;
        readonly source: Schema.NonEmptyString;
    }>>>;
}>;
```
