# Public API: luqu/artifacts

<!-- Changes require maintainer review. -->

## Exports

````text
export interface ArtifactInputs {
    readonly files: Readonly<Record<string, string>>;
    readonly generator: string;
    readonly dependencies: Readonly<Record<string, string>>;
    readonly sources: readonly {
        readonly id: string;
        readonly sha256: string;
    }[];
}

export declare function checkArtifacts(plan: ArtifactInputs, directory: string): Promise<readonly string[]>;

export declare function writeArtifacts(plan: ArtifactInputs, directory: string): Promise<void>;

/** Plans artifact paths without creating files; ownership validation is on by default. */
export declare function planArtifacts(plan: ArtifactInputs, directory: string, options?: {
    readonly validateOwnership?: boolean;
}): Promise<readonly string[]>;

/** Publishes a complete artifact set only when the destination does not exist. */
export declare function writeNewArtifacts(plan: ArtifactInputs, directory: string): Promise<void>;

export declare function checkGenerated(contract: PortableHttpContract, directory: string): Promise<readonly string[]>;

export declare function writeGenerated(contract: PortableHttpContract, directory: string): Promise<void>;

export interface GeneratedArtifacts {
    readonly files: Readonly<Record<string, string>>;
}

export declare function generateClient(input: PortableHttpContract): Promise<GeneratedArtifacts>;

export declare function generateOpenApi(contract: PortableHttpContract, title: string): {
    readonly files: Readonly<Record<string, string>>;
};

/**
 * Generate a TypeScript contract for a bound service.
 *
 * @param name - Binding name used in the generated header and errors.
 * @param contract - Discovered portable HTTP contract.
 * @returns The complete generated TypeScript file, ending with a newline.
 * @throws If the contract cannot be represented by a generated client.
 * @example
 * ```ts
 * const text = await generateServiceContract('api', portableContract);
 * ```
 */
export declare function generateServiceContract(name: string, contract: PortableHttpContract): Promise<string>;

/** Load protobuf tooling only when RPC client generation is requested. */
export declare const generateClients: (...args: Parameters<typeof generateClientsImpl>) => Promise<import("../index.js").ArtifactInputs>;

/** Generate literal client bindings and retained evidence from a portable JSON contract. */
export declare function generateWebModel(source: {
    readonly id: string;
    readonly model?: string;
    readonly bytes: Uint8Array;
}): ArtifactInputs;

export declare const bundleSchemas: (schemas: readonly PortableSchema[]) => SchemaBundle;

export declare const listKeys: Readonly<Record<string, true>>, mapKeys: Readonly<Record<string, true>>, scalarKeys: Readonly<Record<string, true>>, schemaKeys: Readonly<Record<string, true>>;
````

## Referenced, not exported

```text
export declare function generateClients(contract: PortableRpcContract, descriptorBytes: Uint8Array): Promise<ArtifactInputs>;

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
```
