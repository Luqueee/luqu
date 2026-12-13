import type { JsonValue } from '../json-schema';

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
  readonly responses: readonly (DiscoveredSchema & { readonly status: number })[];
}
export class ContractAssemblyError extends Error {
  override readonly name = 'ContractAssemblyError';
  constructor(
    message: string,
    readonly operation: string | undefined,
  ) {
    super(message);
  }
}
