export {
  checkProjects,
  cleanProjects,
  composeInfra,
  discoverWeb,
  generateProjects,
  introspectProject,
  testProjects,
} from './operations';
export type {
  CheckedProject,
  CleanupOptions,
  ComposeOptions,
  ConsentNotice,
  GeneratedProject,
  GenerationOptions,
  IntrospectionOptions,
  SelectionOptions,
  TestOptions,
} from './operations';
export { ComposeError, compose, renderInfra } from './generation/compose-adapter';
export type {
  ComposeDiagnostic,
  ComposeImporter,
  ComposeInput,
  ComposeOptions as ComposeSourceOptions,
  Services,
} from './generation/compose-adapter';
export { KitError, inspect, plan, ref, secret, validate, workspace, write } from './setup';
export type {
  Binding,
  ContainerSpec,
  DatabaseSpec,
  Facts,
  ImageBuild,
  InspectOptions,
  Kind,
  Manifest,
  ManifestBuilder,
  PortSetting,
  Problem,
  ProjectLimits,
  Ready,
  Ref,
  Secret,
  ServiceSpec,
  Start,
  Untrusted,
  Value,
  WebClientSpec,
  WorkspaceProject,
  WriteOptions,
  WriteResult,
} from './setup';
