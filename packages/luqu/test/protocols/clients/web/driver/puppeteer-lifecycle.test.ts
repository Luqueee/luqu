import type * as Puppeteer from 'puppeteer-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { puppeteer } from '../../../../../src/protocols/clients/web-engines';

const fake = vi.hoisted(() => ({ launch: vi.fn() }));
vi.mock('puppeteer-core', async (importOriginal) => {
  const actual = await importOriginal<typeof Puppeteer>();
  return { ...actual, launch: fake.launch };
});

describe('puppeteer launch cancellation', () => {
  beforeEach(() => vi.stubEnv('PUPPETEER_EXECUTABLE_PATH', process.execPath));
  afterEach(() => vi.unstubAllEnvs());

  it('does not start an already aborted launch', async () => {
    fake.launch.mockReset();
    const reason = new Error('cancelled');
    await expect(puppeteer().launch({}, { signal: AbortSignal.abort(reason) })).rejects.toBe(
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
    const result = puppeteer().launch({}, { signal: controller.signal });
    await launchStarted;
    expect(fake.launch).toHaveBeenCalledWith({
      protocol: 'webDriverBiDi',
      executablePath: process.execPath,
    });
    controller.abort(reason);
    acquire({ close });
    await expect(result).rejects.toBe(reason);
    expect(close).toHaveBeenCalledOnce();
  });
});
