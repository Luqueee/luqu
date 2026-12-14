import type {
  Dependency,
  HttpCredentials,
  Input,
  JobOptions,
  OpenApiIgnorable,
  ServiceDefaults,
  ServiceLogs,
  Template,
  job,
  logs,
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
  ServiceDefaults,
  ServiceLogs,
  Template,
];
export type SandboxValues = [
  typeof job,
  typeof logs,
  typeof port,
  typeof serviceWith,
  typeof template,
];
