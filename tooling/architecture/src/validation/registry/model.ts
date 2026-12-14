export type Diagnostic = {
  ruleId: string;
  path: string;
  message: string;
  line?: number;
  column?: number;
  expected?: string;
  actual?: string;
};

export type PackageRecord = {
  name: string;
  profile?: string;
  path: string;
  dependencies: string[];
  entryPoints: string[];
  exportNames?: Record<string, string>;
  modules: string[];
  generatedRoots?: string[];
  nativeGoAnalyzer?: true;
};

export type ModuleRecord = {
  id: string;
  package: string;
  path: string;
  entryPoints: string[];
  allowedModules: string[];
  pure?: boolean;
  effectExecution?: boolean;
  /** Of a driver folder: which family of drivers its shape follows; `relational` when omitted. */
  family?: 'relational' | 'keyvalue' | 'document';
};

export type Registry = {
  version: 1;
  packages: PackageRecord[];
  modules: ModuleRecord[];
  externalDependencies: string[];
  toolingRoots?: string[];
  toolingProfiles?: Record<string, string>;
};

export type Policy = {
  version: 1;
  production: {
    maxFilesPerDirectory: number;
    maxSubdirectories: number;
    maxEntriesPerDirectory: number;
    maxFeatureDepth: number;
    maxFileLines: number;
    maxFunctionLines: number;
    maxComplexity: number;
    maxNesting: number;
    maxParameters: number;
  };
  tests: {
    maxFilesPerDirectory: number;
    maxSubdirectories: number;
    maxEntriesPerDirectory: number;
    maxFeatureDepth: number;
  };
  dependencies: { defaultPolicy: 'deny'; allowCycles: false; allowNonLiteralDynamicImports: false };
  profiles: Record<
    string,
    {
      allowedProfiles: string[];
      tests: 'when-applicable';
      typeTests: 'when-applicable';
      apiReports: 'when-exported' | 'private';
    }
  >;
  barrels: { allowWildcard: false; allowExecutableStatements: false; allowDefaultExport: false };
  exceptions: string;
};

export type ExceptionRecord = {
  ruleId: string;
  path: string;
  reason: string;
  owner: string;
  issue: string;
  expires: string;
};
