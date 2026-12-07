import type { IsolationScope } from '@luqu/runtime';
import type { ServiceSource } from '../../config';

type SourceOptions =
  | { readonly source?: ServiceSource; readonly openapi?: never }
  | { readonly source: ServiceSource; readonly openapi?: string };

/** What a binding can set next to its definition: a source, a deadline, isolation and keeping. */
export type BindingOptions = SourceOptions & {
  readonly timeoutMs?: number;
  readonly isolate?: IsolationScope;
  readonly keep?: 'on-failure';
};
export type SourceBinding = { readonly source: ServiceSource; readonly openapi?: string };
