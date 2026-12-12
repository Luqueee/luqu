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
```
