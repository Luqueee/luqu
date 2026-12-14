import assert from 'node:assert/strict';
import {
  GrpcStatusError,
  documentClient,
  documentSource,
  job,
  logs,
  mergeContracts,
  mongo,
  mongoDriver,
  port,
  runDocumentDriverConformance,
  serviceWith,
  template,
} from 'tinfra';

for (const value of [
  GrpcStatusError,
  documentClient,
  documentSource,
  job,
  logs,
  mergeContracts,
  mongo,
  mongoDriver,
  port,
  runDocumentDriverConformance,
  serviceWith,
  template,
])
  assert.equal(typeof value, 'function');
