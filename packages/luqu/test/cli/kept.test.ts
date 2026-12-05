import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { log } from '../../src/cli/log';
import { waitForKept } from '../../src/cli/commands';

let reported: string[] = [];
beforeEach(() => {
  reported = [];
  vi.spyOn(log, 'warn').mockImplementation((message: string) => void reported.push(message));
});
afterEach(() => vi.restoreAllMocks());

it('says nothing when nothing was kept', async () => {
  await waitForKept({ kept: async () => [] }, new AbortController().signal);
  expect(reported).toEqual([]);
});

it('lists what was kept and does not wait when there is no terminal', async () => {
  await waitForKept(
    { kept: async () => ['postgres://a', 'postgres://b'] },
    AbortSignal.timeout(5000),
  );
  expect(reported).toEqual(['Kept after failed tests:\n  postgres://a\n  postgres://b']);
});

it('does not fail the run when the kept databases cannot be listed', async () => {
  await expect(
    waitForKept(
      { kept: async () => Promise.reject(new Error('down')) },
      new AbortController().signal,
    ),
  ).resolves.toBeUndefined();
  expect(reported).toEqual([]);
});
