import { expect, it } from 'vitest';
import { describeError } from '../../src/report';

function chain(...messages: string[]): Error {
  let error = new Error(messages.at(-1));
  for (const message of messages.slice(0, -1).toReversed())
    error = new Error(message, { cause: error });
  return error;
}

it('prints the message alone when there is no cause', () => {
  expect(describeError(new Error('boom'))).toBe('boom');
});

it('prints one caused by line per link of the chain', () => {
  expect(describeError(chain('Resource apiDb failed', 'not ready', 'ECONNREFUSED'))).toBe(
    'Resource apiDb failed\n  caused by: not ready\n  caused by: ECONNREFUSED',
  );
});

it('skips a cause that repeats the previous line and an empty one', () => {
  expect(describeError(chain('a', 'a', '', 'b', 'b'))).toBe('a\n  caused by: b');
});

it('stops the chain at five links', () => {
  const lines = describeError(chain('0', '1', '2', '3', '4', '5', '6', '7')).split('\n');
  expect(lines).toEqual(['0', ...['1', '2', '3', '4', '5'].map((m) => `  caused by: ${m}`)]);
});

it('does not loop on a circular cause', () => {
  const a = new Error('a');
  const b = new Error('b', { cause: a });
  a.cause = b;
  expect(describeError(a)).toBe('a\n  caused by: b');
});

it('lists the members of an AggregateError, capped, with their own causes', () => {
  const members = Array.from({ length: 7 }, (_, i) => new Error(`m${i}`));
  expect(
    describeError(new AggregateError(members, 'Execution and cleanup failed')).split('\n'),
  ).toEqual([
    'Execution and cleanup failed',
    ...members.slice(0, 5).map((m) => `  caused by: ${m.message}`),
  ]);
  expect(describeError(new AggregateError([chain('x', 'y')], 'agg'))).toBe(
    'agg\n  caused by: x\n  caused by: y',
  );
});

it('indents the members of an aggregate found down the chain', () => {
  const error = new Error('top', { cause: new AggregateError([new Error('m1')], 'inner') });
  expect(describeError(error)).toBe('top\n  caused by: inner\n    caused by: m1');
});

it('shows a cause that is not an Error with String()', () => {
  expect(describeError(new Error('a', { cause: 'plain' }))).toBe('a\n  caused by: plain');
  expect(describeError(new Error('a', { cause: { code: 1 } }))).toBe(
    'a\n  caused by: [object Object]',
  );
});
