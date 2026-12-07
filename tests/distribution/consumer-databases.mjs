import assert from 'node:assert/strict';
import { dragonfly, mysql, redis, valkey } from '@luqu/containers';
import {
  mysqlDriver,
  mysqlIsolation,
  postgresDriver,
  postgresIsolation,
  redisDriver,
} from '@luqu/databases';
import {
  ConstraintViolation,
  defineKeyValueDriver,
  defineRelationalDriver,
  isRow,
  keyValueClient,
  keyValueSource,
  relationalClient,
  relationalIsolation,
  relationalSchemaSource,
  runKeyValueDriverConformance,
  runRelationalDriverConformance,
} from '@luqu/runtime';

for (const value of [
  postgresIsolation,
  mysqlIsolation,
  defineKeyValueDriver,
  defineRelationalDriver,
  isRow,
  keyValueClient,
  keyValueSource,
  relationalClient,
  relationalIsolation,
  relationalSchemaSource,
  runKeyValueDriverConformance,
  runRelationalDriverConformance,
])
  assert.equal(typeof value, 'function');
assert.equal(typeof postgresDriver.connect, 'function');
assert.equal(typeof mysqlDriver.connect, 'function');
assert.equal(typeof mysql, 'function');
assert.equal(typeof redisDriver.connect, 'function');
for (const resource of [redis, valkey, dragonfly]) assert.equal(typeof resource, 'function');

const violation = new ConstraintViolation('unique', 'users', 'email', new Error('native'));
assert.equal(violation.code, 'constraint_violation');
assert.equal(violation.kind, 'unique');
assert.match(violation.message, /users/);
