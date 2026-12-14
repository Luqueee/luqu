import assert from 'node:assert/strict';
import { job, logs, port, serviceWith, template } from 'tinfra';

for (const value of [job, logs, port, serviceWith, template])
  assert.equal(typeof value, 'function');
