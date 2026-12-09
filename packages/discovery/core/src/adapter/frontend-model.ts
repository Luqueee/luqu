/** Package managers supported by frontend start plans. */
export type FrontendManager = 'npm' | 'pnpm' | 'bun' | 'yarn';

/** A limitation or conflict discovered while inspecting or planning a frontend. */
export interface FrontendDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly source?: string;
}

/** Inspection facts with their source; these do not select or execute anything. */
export interface FrontendEvidence {
  readonly managers: readonly { readonly name: FrontendManager; readonly source: string }[];
  readonly scripts: readonly {
    readonly name: string;
    readonly source: string;
    readonly fixedPort?: number;
  }[];
  readonly diagnostics: readonly FrontendDiagnostic[];
}

/** Data for an explicitly authorized service start, not a running process. */
export interface StartPlan {
  /** Executable and arguments, without a shell command string. */
  readonly command: readonly string[];
  readonly cwd: string;
  /** Environment overrides passed to the selected script. */
  readonly env: Readonly<Record<string, string>>;
  readonly port: { readonly kind: 'fixed'; readonly value: number };
  readonly readiness: { readonly type: 'http' | 'tcp'; readonly path?: string };
  readonly diagnostics: readonly FrontendDiagnostic[];
}

/** A start plan or the diagnostics preventing a plan. */
export type StartPlanResult =
  | { readonly ok: true; readonly plan: StartPlan }
  | { readonly ok: false; readonly diagnostics: readonly FrontendDiagnostic[] };

/** Explicit frontend planning capability, independent of process lifecycle. */
export interface FrontendAdapter {
  readonly id: string;
  readonly planStart: (input: {
    readonly projectRoot: string;
    readonly evidence: FrontendEvidence;
    readonly manager: FrontendManager;
    readonly script: string;
    /** Application port explicitly confirmed by the caller when inspection cannot prove it. */
    readonly fixedPort?: number;
  }) => StartPlanResult;
}
