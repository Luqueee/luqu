import type { PortableContract } from '../portable';

import type { PortableSchema } from '../json-schema';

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
  readonly requestBody?: { readonly required: boolean; readonly schema: string };
  readonly source: string;
  readonly pointer: string;
}

export interface PortableHttpContract extends PortableContract<'http'> {
  readonly version: 1;
  readonly schemas: readonly PortableSchema[];
  readonly operations: readonly PortableHttpOperation[];
}
