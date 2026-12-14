import assert from 'node:assert/strict';
import { job, logs, mergeContracts, port, serviceWith, template } from 'tinfra';

for (const value of [job, logs, mergeContracts, port, serviceWith, template])
  assert.equal(typeof value, 'function');
