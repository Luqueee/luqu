export type WebDiscoveryLevel = 'N0' | 'N1';

/** JSON-compatible evidence, independent of any framework or browser. */
export type WebEvidenceValue =
  | null
  | boolean
  | number
  | string
  | readonly WebEvidenceValue[]
  | { readonly [key: string]: WebEvidenceValue };

export interface WebEvidence {
  /** Facts with the same kind and subject describe the same thing. */
  readonly kind: string;
  readonly subject: string;
  readonly value: WebEvidenceValue;
  readonly provenance: {
    readonly kind: 'static' | 'observed';
    readonly source: string;
  };
}

export interface WebDiscoveryDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly source?: string;
}

/** Bounded project access compatible with Kit's ProjectFiles value. */
export interface ProjectFilesPort {
  /** Listed project-relative paths using `/` separators. */
  readonly paths: readonly string[];
  /** Omitted or truncated paths, with the reason they were omitted. */
  skipped(): readonly string[];
  /** Text for a listed path only, or undefined when unavailable. */
  read(path: string): Promise<string | undefined>;
  /** Read one complete installed package manifest within the provider's bounds, or undefined. */
  readInstalledManifest?(packageName: string): Promise<string | undefined>;
}

/**
 * Optional bounded local-project access. When supplied, detectors must read only through this port.
 */
export interface WebDiscoveryContext {
  readonly cwd: string;
  readonly signal: AbortSignal;
  readonly files?: ProjectFilesPort;
}

export interface WebDiscoveryAdapter {
  /** Stable adapter identity, unique within a resolver call. */
  readonly id: string;
  readonly level: WebDiscoveryLevel;
  /** A non-match never invokes discovery or fingerprinting. */
  readonly detect: (context: WebDiscoveryContext) => Promise<{
    readonly matched: boolean;
    readonly diagnostics: readonly WebDiscoveryDiagnostic[];
  }>;
  readonly discover: (context: WebDiscoveryContext) => Promise<{
    readonly evidence: readonly WebEvidence[];
    readonly diagnostics: readonly WebDiscoveryDiagnostic[];
  }>;
  /** Complete N1 digest including detection inputs and adapter version; absent disables caching. */
  readonly fingerprint?: (context: WebDiscoveryContext) => Promise<string | undefined>;
}

export interface WebEvidenceConflict {
  readonly kind: string;
  readonly subject: string;
  readonly evidence: readonly WebEvidence[];
}

export interface WebDiscoveryResult {
  readonly level: WebDiscoveryLevel | undefined;
  readonly evidence: readonly WebEvidence[];
  readonly diagnostics: readonly WebDiscoveryDiagnostic[];
  readonly conflicts: readonly WebEvidenceConflict[];
  /** Matched N1 adapters only; undefined fingerprints disable caching for that adapter. */
  readonly fingerprints: readonly {
    readonly adapter: string;
    readonly fingerprint: string | undefined;
  }[];
}
