import type { GeneratorCapability, IsolationScope, MissingBinary } from '../../resources';
import type { ServiceSource } from '../config';
import type { ClientFactory } from '../clients';

type SourceOptions =
  | { readonly source?: ServiceSource; readonly openapi?: never }
  | { readonly source: ServiceSource; readonly openapi?: string };

/** What a binding can set next to its definition: a source, a deadline, isolation, a fresh instance per scope and keeping. */
export type BindingOptions = SourceOptions & {
  readonly timeoutMs?: number;
  readonly isolate?: IsolationScope;
  readonly fresh?: IsolationScope;
  readonly keep?: 'on-failure';
};
export type WebBindingMetadata = {
  readonly command: readonly string[];
  readonly cwd: string;
  readonly port: number;
  readonly driver: 'playwright' | 'puppeteer';
  /** Tests whether text contains an explicitly configured service environment value. */
  readonly containsProtected: (text: string) => boolean;
};
export type SourceBinding = { readonly source: ServiceSource; readonly openapi?: string };

export interface TinfraInspection {
  /** Returns the discovery sources declared on resource bindings. */
  sources(): Readonly<Record<string, SourceBinding>>;
  /** Returns the generation capabilities contributed by configured resources and importers. */
  generators(): readonly GeneratorCapability[];
  /**
   * Returns safe, explicit execution metadata for a direct web service binding, without building
   * resource factories or exposing environment values.
   */
  webBinding(name: string): WebBindingMetadata | undefined;
  /**
   * Returns the executables declared with `requires` that are not on the `PATH` of the services of
   * `names` (every binding by default) and of what they need, without starting anything.
   */
  missingBinaries(names?: readonly string[]): readonly MissingBinary[];
}

export type FactoryBindingOptions<Client> = BindingOptions & {
  readonly client: ClientFactory<Client>;
  readonly clientScope?: 'test';
  readonly contract?: never;
  readonly schema?: never;
  readonly store?: never;
  readonly documents?: never;
};
