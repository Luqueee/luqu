import assert from 'node:assert/strict';
import {
  KitError,
  checkProjects,
  cleanProjects,
  composeInfra,
  discoverWeb,
  doctorProjects,
  generateProjects,
  inspect,
  introspectProject,
  projectPlan as plan,
  projectRef as ref,
  secret,
  testProjects,
  validate,
  workspace,
  write,
} from 'tinfra';
import * as kit from '@tinfra/kit';

for (const value of [
  checkProjects,
  cleanProjects,
  composeInfra,
  discoverWeb,
  doctorProjects,
  generateProjects,
  introspectProject,
  testProjects,
]) {
  assert.equal(typeof value, 'function');
}
assert.deepEqual(
  { KitError, inspect, plan, ref, secret, validate, workspace, write },
  {
    KitError: kit.KitError,
    inspect: kit.inspect,
    plan: kit.plan,
    ref: kit.ref,
    secret: kit.secret,
    validate: kit.validate,
    workspace: kit.workspace,
    write: kit.write,
  },
);
