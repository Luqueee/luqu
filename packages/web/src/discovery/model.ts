/** Limits on an explicitly authorized observation. All values are safe integers; depth may be zero. */
export interface WebObservationLimits {
  /** Maximum attempted page navigations; defaults to 25. */
  readonly pages?: number;
  /** Maximum link depth from the target; defaults to 2. */
  readonly depth?: number;
  /** Maximum observation time in milliseconds, including browser launch; defaults to 30000. */
  readonly timeMs?: number;
  /** Maximum semantic elements per page; defaults to 200. */
  readonly elements?: number;
  /** Maximum links per page; defaults to 100. */
  readonly links?: number;
}

/** Disclosure shown to the consent callback before browser launch and returned in diagnostics. */
export interface WebObservationNotice {
  /** Target without URL credentials, query parameters, or fragment. */
  readonly target: string;
  /** Effective limits after applying defaults. */
  readonly limits: Required<WebObservationLimits>;
  /** Browser side effects and privacy risks, including limits on redaction. */
  readonly risks: string;
  /** What can be missed and how links and redirects are handled. */
  readonly coverage: string;
}

/** Configuration for a borrowed application that is already running. */
export interface WebObservationOptions {
  /** Absolute HTTP(S) URL without credentials; query and fragment remain in navigation. */
  readonly target: string;
  /** Per-observation bounds; omitted values use their documented defaults. */
  readonly limits?: WebObservationLimits;
  /** Returns true when text contains a protected value and must not enter discovery output. */
  readonly containsProtected?: (text: string) => boolean;
  /** Called before launch with the notice; only an explicit `true` grants observation. */
  readonly consent: (notice: WebObservationNotice) => boolean | Promise<boolean>;
}
