import assert from 'node:assert/strict';
import { external, tinfra } from 'tinfra';

const calls = [];
const lq = tinfra.bind('sim', external({ url: 'http://sim' }), {
  expect: {
    used: (outputs) => {
      calls.push(outputs.url);
      return false;
    },
    reason: 'nothing reached it',
  },
});

// A binding that was not started is not checked.
await tinfra
  .bind('other', external({ url: 'o' }))
  .start(['other'])
  .then((env) => env[Symbol.asyncDispose]());
await lq.host(['sim']).then((host) => host.close({ failed: true }));
assert.deepEqual(calls, []);

// When the session ends, an unused binding fails it by name, with the reason.
const host = await lq.host(['sim']);
await assert.rejects(
  () => host.close(),
  (error) =>
    error.code === 'expectation_failed' &&
    error.message ===
      'Binding "sim" was expected to be used during the session, but it was not: nothing reached it',
);
assert.deepEqual(calls, ['http://sim']);
