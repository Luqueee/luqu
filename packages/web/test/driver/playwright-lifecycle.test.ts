import { describe, expect, it, vi } from 'vitest';
import { playwright } from '../../src/engines';

const fake = vi.hoisted(() => ({ launch: vi.fn() }));
vi.mock('playwright-core', () => ({ chromium: { launch: fake.launch } }));

describe('playwright launch cancellation', () => {
  it('does not start an already aborted launch', async () => {
    fake.launch.mockReset();
    const reason = new Error('cancelled');
    await expect(playwright().launch({}, { signal: AbortSignal.abort(reason) })).rejects.toBe(
      reason,
    );
    expect(fake.launch).not.toHaveBeenCalled();
  });

  it('closes a browser acquired after cancellation before rejecting', async () => {
    fake.launch.mockReset();
    let acquire!: (browser: { close: () => Promise<void> }) => void;
    let started!: () => void;
    const launchStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    fake.launch.mockImplementation(() => {
      started();
      return new Promise((resolve) => {
        acquire = resolve;
      });
    });
    const close = vi.fn(async () => {});
    const controller = new AbortController();
    const reason = new Error('cancelled');
    const result = playwright().launch({}, { signal: controller.signal });
    await launchStarted;
    controller.abort(reason);
    acquire({ close });
    await expect(result).rejects.toBe(reason);
    expect(close).toHaveBeenCalledOnce();
  });

  it('rejects direct requests for unsupported capture without opening a context', async () => {
    const newContext = vi.fn();
    fake.launch.mockReset();
    fake.launch.mockResolvedValue({ newContext, close: async () => {} });
    await using browser = await playwright().launch({}, { signal: new AbortController().signal });
    await expect(browser.newContext({ bodies: { maxBytes: 3 } })).rejects.toThrow(
      'Body capture unavailable: request, response',
    );
    expect(newContext).not.toHaveBeenCalled();
  });
});
