import assert from 'node:assert/strict';
import { sweep } from 'tinfra/vitest';

// A sweep runs every step, records a failure and throws once, at the end.
const lines = [];
const checks = sweep({ log: (line) => lines.push(line) });
await checks.run('passes', () => {});
await checks.run('fails', () => {
  throw new Error('nope');
});
assert.deepEqual(
  checks.steps.map((step) => step.ok),
  [true, false],
);
assert.throws(() => checks.finish(), { message: '1 of 2 steps failed: fails' });
assert.ok(lines.includes('FAIL fails: nope'));
