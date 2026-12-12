import assert from 'node:assert/strict';
import { nestlet, runWorkspaceRuntimeConformance, sshDocker, workspaces } from '@luqu/workspaces';
import { dragonfly, mysql, redis, valkey } from 'luqu/resources';
import {
  mysqlDriver,
  mysqlIsolation,
  postgresDriver,
  postgresIsolation,
  redisDriver,
} from 'luqu/resources';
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
} from 'luqu';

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

const workspaceRuntime = {
  kind: 'fake',
  connect: async () => ({
    acquire: async () => ({
      failed: new Promise(() => {}),
      ready: async () => ({ host: '127.0.0.1', port: 4000 }),
      release: async () => {},
    }),
    close: async () => {},
  }),
};
const workspace = workspaces(workspaceRuntime)('spec', { readyPath: '/health' });
assert.equal(workspace.kind, 'workspace:fake');
assert.deepEqual(workspace.provider.outputs, ['url']);
assert.equal(workspace.config.readyPath, '/health');
assert.equal(runWorkspaceRuntimeConformance(workspaceRuntime, { spec: 'spec' }).length, 4);
// The optional client is loaded only when a workspace starts.
assert.equal(nestlet({ socketPath: '/run/nestlet.sock' }).kind, 'nestlet');
assert.equal(sshDocker('lab').kind, 'ssh-docker');
assert.throws(() => sshDocker('-oProxyCommand=x'), /Invalid SSH host/);
