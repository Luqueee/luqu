import { expect, it } from 'vitest';
import { retry } from '../../src/runner/docker';

it('returns the first success after transient failures', () => {
  let calls = 0;
  const value = retry(
    3,
    () => {
      calls++;
      if (calls < 3) throw new Error(`network ${calls}`);
      return 'ok';
    },
    0,
  );
  expect(value).toBe('ok');
  expect(calls).toBe(3);
});

it('rethrows the last error once the attempts are spent', () => {
  let calls = 0;
  expect(() =>
    retry(
      3,
      () => {
        throw new Error(`failure ${++calls}`);
      },
      0,
    ),
  ).toThrow('failure 3');
  expect(calls).toBe(3);
});
