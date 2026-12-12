# Public API: @luqu/clients

<!-- Changes require maintainer review. -->

## Exports

```text
export declare function grpcJs(options: GrpcClientOptions): GrpcClient;

export declare class UnaryCallError extends Error {
    readonly result: UnaryResult<unknown>;
    constructor(result: UnaryResult<unknown>);
}

export type Metadata = Readonly<Record<string, readonly (string | Uint8Array)[]>>;

export interface UnaryOptions {
    readonly metadata?: Metadata;
    readonly signal?: AbortSignal;
    readonly timeoutMs?: number;
}

export interface UnaryStatus {
    readonly code: number;
    readonly message: string;
}

export type UnaryResult<T> = {
    readonly status: UnaryStatus;
    readonly headers: Metadata;
    readonly trailers: Metadata;
    readonly data: T;
} | {
    readonly status: UnaryStatus;
    readonly headers: Metadata;
    readonly trailers: Metadata;
    readonly error: Error;
    readonly data?: T;
    readonly decodeError?: Error;
};

export interface UnaryMethod<I, O> {
    call(input: I, options?: UnaryOptions): Promise<O>;
    result(input: I, options?: UnaryOptions): Promise<UnaryResult<O>>;
}

export type ClientSecurity = {
    readonly kind: 'insecure';
} | {
    readonly kind: 'tls';
    readonly ca?: string | Uint8Array;
    readonly cert?: string | Uint8Array;
    readonly key?: string | Uint8Array;
};

export type GrpcClientOptions = {
    readonly baseUrl: string;
    readonly socketPath?: never;
    readonly security: ClientSecurity;
} | {
    readonly socketPath: string;
    readonly baseUrl?: never;
    readonly security: {
        readonly kind: 'insecure';
    };
};

export interface GrpcClient extends AsyncDisposable {
    bind<M extends DescMethodUnary>(method: M): UnaryMethod<MessageInitShape<M['input']>, MessageShape<M['output']>>;
}
```
