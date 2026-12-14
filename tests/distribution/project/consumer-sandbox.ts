import type {
  Dependency,
  HttpCredentials,
  Input,
  JobOptions,
  OpenApiIgnorable,
  OpenApiSourceOptions,
  ServiceDefaults,
  ServiceLogs,
  Template,
  job,
  logs,
  mergeContracts,
  port,
  serviceWith,
  template,
} from 'tinfra';

export type SandboxTypes = [
  Dependency,
  HttpCredentials,
  Input,
  JobOptions,
  OpenApiIgnorable,
  OpenApiSourceOptions,
  ServiceDefaults,
  ServiceLogs,
  Template,
];
export type SandboxValues = [
  typeof job,
  typeof logs,
  typeof mergeContracts,
  typeof port,
  typeof serviceWith,
  typeof template,
];
