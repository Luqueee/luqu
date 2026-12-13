import { expect, it } from 'vitest';
import { parseAdd } from '../../src/add';

it('reads the path and the flags, and rejects what tinfra add does not accept', () => {
  expect(parseAdd(['services/billing'])).toEqual({ path: 'services/billing', yes: false });
  expect(parseAdd(['.', '--yes', '--run=container'])).toEqual({
    path: '.',
    yes: true,
    run: 'container',
  });
  for (const bad of [[], ['a', 'b'], ['a', '--run=cloud'], ['a', '--check'], ['--yes']])
    expect(parseAdd(bad)).toBeUndefined();
});
