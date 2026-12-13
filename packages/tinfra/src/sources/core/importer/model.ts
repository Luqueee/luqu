export interface ImportDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly source?: string;
  readonly pointer?: string;
}

export interface ImportResult<TContract> {
  readonly contract: TContract;
  readonly diagnostics: readonly ImportDiagnostic[];
}

export interface ContractImporter<TOptions, TResult> {
  readonly id: string;
  readonly version: string;
  readonly sourceFormat: string;
  readonly requiredCapabilities: readonly string[];
  readonly load: (options: TOptions) => TResult;
}
