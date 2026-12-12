import type { StandardSchemaV1 } from '@standard-schema/spec';

export type GetOperation<
  TParams extends StandardSchemaV1 | undefined = undefined,
  TResponse extends StandardSchemaV1 = StandardSchemaV1,
> = {
  readonly method: 'GET';
  readonly path: string;
  readonly response: TResponse;
  readonly responses?: Readonly<Record<number, StandardSchemaV1 | undefined>>;
} & (TParams extends StandardSchemaV1 ? { readonly params: TParams } : { readonly params?: never });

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
} & (
  | {
      readonly response: StandardSchemaV1;
      readonly responses?: Readonly<Record<number, StandardSchemaV1 | undefined>>;
    }
  | {
      readonly response?: StandardSchemaV1 | undefined;
      readonly responses: Readonly<Record<number, StandardSchemaV1 | undefined>>;
    }
) &
  (
    | { readonly params?: StandardSchemaV1; readonly input?: never }
    | { readonly input: HttpInput; readonly params?: never }
  );

export type HttpContract = Readonly<Record<string, HttpOperation>>;

export function defineHttpContract<const TContract extends HttpContract>(
  contract: TContract,
): TContract {
  return contract;
}
