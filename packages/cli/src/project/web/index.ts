export {
  assertSafeAutomaticWebWrite,
  automaticWebInputs,
  discoveredWebArtifacts,
  shouldCheckObservedWeb,
  webAdapter,
} from './adapter';
export {
  assertDistinctAutomaticWeb,
  assertOneWebTarget,
  discoverWeb,
  failWithoutWebTarget,
  isPathlessWeb,
  resolveConfiguredWebModel,
  resolveWebModel,
  resolveWebModelForRequest,
  shouldSkipWeb,
  validateWebModel,
} from './discover';
export { observeConfiguredWeb } from './service-observation';
export { checkObservedArtifacts } from './saved-artifacts';
export type { AutomaticWebRequest, ResolvedWebModel } from './discover';
