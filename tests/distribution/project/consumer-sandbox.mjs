import assert from 'node:assert/strict';
import { GrpcStatusError, job, logs, mergeContracts, port, serviceWith, template } from 'tinfra';

for (const value of [GrpcStatusError, job, logs, mergeContracts, port, serviceWith, template])
  assert.equal(typeof value, 'function');
