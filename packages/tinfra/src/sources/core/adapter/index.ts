export { defineSourceAdapter } from './define';
export type { SourceAdapter, SourceAdapterDefinition, SourceContext } from './model';
export { resolveWebDiscovery } from './web-resolve';
export type {
  FrontendAdapter,
  FrontendDiagnostic,
  FrontendEvidence,
  FrontendManager,
  StartPlan,
  StartPlanResult,
} from './frontend-model';
export type {
  WebDiscoveryAdapter,
  WebDiscoveryContext,
  WebDiscoveryDiagnostic,
  WebDiscoveryLevel,
  WebDiscoveryResult,
  ProjectFilesPort,
  WebEvidence,
  WebEvidenceConflict,
  WebEvidenceValue,
} from './web-model';
