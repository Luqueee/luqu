import { afterEach, expect, it } from 'vitest';
import { nodeTest } from '../../../src/runtime/node-test';

afterEach(() => {
  delete process.env['LUQU_OUTPUTS'];
});

it('has no outputs outside luqu test', () => {
  expect(nodeTest.outputs()).toBeUndefined();
});

it('reads the outputs luqu test hands over', () => {
  process.env['LUQU_OUTPUTS'] = JSON.stringify({ db: { url: 'postgres://db' } });
  expect(nodeTest.outputs()).toEqual({ db: { url: 'postgres://db' } });
});

it('rejects outputs that are not those of a project', () => {
  process.env['LUQU_OUTPUTS'] = JSON.stringify({ db: { port: 5432 } });
  expect(() => nodeTest.outputs()).toThrow('LUQU_OUTPUTS');
});
