import assert from 'node:assert/strict';
import { mysql } from '@luqu/containers';
import { mysqlDriver, mysqlIsolation, postgresDriver, postgresIsolation } from '@luqu/databases';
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
  postgresIsolation,
  mysqlIsolation,
  defineRelationalDriver,
  isRow,
  relationalClient,
  relationalIsolation,
  relationalSchemaSource,
  runRelationalDriverConformance,
])
  assert.equal(typeof value, 'function');
assert.equal(typeof postgresDriver.connect, 'function');
assert.equal(typeof mysqlDriver.connect, 'function');
assert.equal(typeof mysql, 'function');

const violation = new ConstraintViolation('unique', 'users', 'email', new Error('native'));
assert.equal(violation.code, 'constraint_violation');
assert.equal(violation.kind, 'unique');
assert.match(violation.message, /users/);
