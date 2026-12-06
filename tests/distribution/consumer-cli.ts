import type {
  addProject,
  AddOptions,
  AddResult,
  checkProjects,
  generateProjects,
  testProjects,
  cleanProjects,
  CheckedProject,
  CommandOptions,
  GeneratedProject,
} from '@luqu/cli';
import type {
  inspect,
  plan,
  ref,
  secret,
  validate,
  write,
  probe,
  workspace,
  Binding,
  ContainerSpec,
  DatabaseSpec,
  Facts,
  ImageBuild,
  InspectOptions,
  KitError,
  Manifest,
  ManifestBuilder,
  Problem,
  Ready as KitReady,
  Ref as KitRef,
  Secret,
  ServiceSpec,
  Value,
  WriteOptions,
  WriteResult,
  Kind,
  PortSetting,
  ProbeResult,
  WorkspaceProject,
  ProbeOptions,
  ProbeProblem,
  ProjectLimits,
  Start,
  Untrusted,
} from '@luqu/kit';
import type {
  Fork,
  Isolation,
  IsolationContext,
  IsolationScope,
  LuquError,
  Plugin,
  Ready,
} from '@luqu/runtime';
import type {
  Generated,
  LuquError as FacadeLuquError,
  generated,
  Plugin as FacadePlugin,
  SessionScope,
  SuiteScope,
} from 'luqu';
import type {
  compose,
  renderInfra,
  ComposeDiagnostic,
  ComposeError,
  ComposeImporter,
  ComposeInput,
  ComposeOptions,
  Services,
} from '@luqu/compose';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;

export type IsolationExports = [Fork, Isolation, IsolationContext, IsolationScope];
export type CliExports = [
  typeof testProjects,
  typeof cleanProjects,
  typeof addProject,
  AddOptions,
  AddResult,
  GeneratedProject,
  CheckedProject,
];
export const generateOptions: Same<
  Parameters<typeof generateProjects>[0],
  CommandOptions | undefined
> = true;
export const checkOptions: Same<Parameters<typeof checkProjects>[0], CommandOptions | undefined> =
  true;

export type ComposeExports = [
  typeof compose,
  typeof renderInfra,
  typeof ComposeError,
  ComposeDiagnostic,
  ComposeInput,
  ComposeOptions,
  Services,
];
export const composeImporter: Same<
  ComposeImporter<{ db: { host: string } }>['resources']['db']['config'],
  unknown
> = true;

export type KitExports = [
  typeof inspect,
  typeof plan,
  typeof ref,
  typeof secret,
  typeof validate,
  typeof write,
  typeof probe,
  typeof workspace,
  typeof KitError,
  [Binding, ContainerSpec, DatabaseSpec, ImageBuild, Manifest, ManifestBuilder, Problem],
  [
    KitReady,
    KitRef,
    Secret,
    ServiceSpec,
    Value,
    WriteOptions,
    WriteResult,
    ProbeResult,
    ProbeOptions,
    ProbeProblem,
    WorkspaceProject,
  ],
  Facts,
  InspectOptions,
  Kind,
  PortSetting,
  ProjectLimits,
  Start,
  Untrusted,
];
export type ErrorExports = [typeof LuquError, typeof FacadeLuquError, Ready];
export type ScopeExports = [SessionScope<{}, never>, SuiteScope<{}, never>, FacadePlugin, Plugin];
export type GeneratedExports = [typeof generated, Generated<{ readonly ping: () => string }>];
