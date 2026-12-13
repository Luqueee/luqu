import { describe, expect, it, vi } from 'vitest';
import { playwright } from '../../../../../src/protocols/clients/web-engines';

const fake = vi.hoisted(() => ({ launch: vi.fn(), firefox: vi.fn(), webkit: vi.fn() }));
vi.mock('playwright-core', () => ({
  chromium: { launch: fake.launch, executablePath: () => process.execPath },
  firefox: { launch: fake.firefox },
  webkit: { launch: fake.webkit },
}));

describe('playwright launch cancellation', () => {
  it.each([
    [
      'chromium',
      'launch',
      { chromiumSandbox: true, executablePath: process.execPath, headless: false },
    ],
    ['firefox', 'firefox', { headless: false }],
    ['webkit', 'webkit', { headless: false }],
  ] as const)('uses the correct sandbox options for %s', async (browserName, key, expected) => {
    const launch = fake[key];
    launch.mockReset();
    const close = vi.fn(async () => {});
    launch.mockResolvedValue({ close });
    await using browser = await playwright().launch(
      { browser: browserName, headless: false },
      { signal: new AbortController().signal },
    );
    expect(launch).toHaveBeenCalledOnce();
    expect(launch).toHaveBeenCalledWith(expected);
    await browser.close();
    expect(close).toHaveBeenCalledOnce();
  });

  it('propagates a Chromium sandbox failure without retrying unsandboxed', async () => {
    const error = new Error('Chromium sandbox unavailable');
    fake.launch.mockReset();
    fake.launch.mockRejectedValue(error);
    await expect(playwright().launch({}, { signal: new AbortController().signal })).rejects.toBe(
      error,
    );
    expect(fake.launch).toHaveBeenCalledOnce();
    expect(fake.launch).toHaveBeenCalledWith({
      chromiumSandbox: true,
      executablePath: process.execPath,
    });
  });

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
