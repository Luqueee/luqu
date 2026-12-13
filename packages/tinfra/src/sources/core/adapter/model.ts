import type { ImportResult } from '../importer';

export interface SourceContext {
  /** Directory of the Tinfra configuration; relative paths in a source resolve against it. */
  readonly cwd: string;
  readonly signal: AbortSignal;
}

/**
 * A framework or format that can turn a configured source into a contract.
 * `source` is the raw `source` object of a service in the configuration, `kind` included.
 */
export interface SourceAdapter<TContract> {
  readonly kind: string;
  /** Changing the version invalidates every cached discovery of this adapter. */
  readonly version: string;
  /** Optional generation dependencies by stable generator identity (for example `source:api`). */
  readonly dependsOn?: readonly string[];
  readonly discover: (source: unknown, context: SourceContext) => Promise<ImportResult<TContract>>;
  /**
   * Digest of everything the discovery result depends on (sources, toolchain, adapter code).
   * Returns `undefined` when the inputs cannot be fingerprinted safely, which disables caching.
   */
  readonly fingerprint: (source: unknown, context: SourceContext) => Promise<string | undefined>;
}

export interface SourceAdapterDefinition<TOptions, TContract> {
  readonly kind: string;
  readonly version: string;
  /** Optional generation dependencies by stable generator identity (for example `source:api`). */
  readonly dependsOn?: readonly string[];
  /** Validates and normalises the raw source; throws with an actionable message. */
  readonly decode: (source: unknown) => TOptions;
  readonly discover: (
    options: TOptions,
    context: SourceContext,
  ) => Promise<ImportResult<TContract>>;
  readonly fingerprint: (options: TOptions, context: SourceContext) => Promise<string | undefined>;
}
