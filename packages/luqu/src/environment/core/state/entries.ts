import type { Capabilities, Handle, IsolationScope } from '@luqu/runtime';
import type { ServiceSource } from '../../../config';
import type { ResourceClientFactory } from '../../clients';
import type { ScopeKind } from '../../types';

export interface ResourceEntry {
  readonly kind: 'resource';
  readonly build: (handles: Readonly<Record<string, Handle>>) => unknown;
  /** Adds `client` to what the test receives for this resource, built from its outputs. */
  readonly client?: ResourceClientFactory;
  readonly clientScope?: 'test';
  readonly timeoutMs?: number;
  /** A private copy of the resource per scope of this kind; see `Resource.isolate`. */
  readonly isolate?: IsolationScope;
  /** A new instance of the resource per scope of this kind; see `Resource.fresh`. */
  readonly fresh?: IsolationScope;
  readonly keep?: 'on-failure';
  readonly source?: ServiceSource;
  readonly openapi?: string;
}

export interface ValueEntry {
  readonly kind: 'value';
  readonly scope: ScopeKind;
  readonly needs: readonly string[];
  readonly build: (values: Readonly<Record<string, unknown>>) => unknown;
  readonly dispose?: (value: unknown) => void | Promise<void>;
}

export type Entry = ResourceEntry | ValueEntry;

export interface State {
  readonly entries: ReadonlyMap<string, Entry>;
  readonly capabilities: Capabilities;
  readonly testing?: { readonly inferNeeds: boolean };
}

export const rank: Readonly<Record<ScopeKind, number>> = { session: 0, suite: 1, test: 2 };
