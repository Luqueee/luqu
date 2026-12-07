import assert from 'node:assert/strict';
import { postgresDriver, postgresIsolation } from '@luqu/databases';
import {
  ConstraintViolation,
  defineRelationalDriver,
  isRow,
  relationalClient,
  relationalIsolation,
  relationalSchemaSource,
  runRelationalDriverConformance,
} from '@luqu/runtime';

for (const value of [
  postgresDriver,
  postgresIsolation,
  defineRelationalDriver,
  isRow,
  relationalClient,
  relationalIsolation,
  relationalSchemaSource,
  runRelationalDriverConformance,
])
  assert.equal(typeof value, 'function');

const violation = new ConstraintViolation('unique', 'users', 'email', new Error('native'));
assert.equal(violation.code, 'constraint_violation');
assert.equal(violation.kind, 'unique');
assert.match(violation.message, /users/);
