import type * as Fs from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import { importDescriptorSet } from '../../../../../src/sources/compiler/importers/descriptors/import';

const { close, read, replacement } = vi.hoisted(() => ({
  close: vi.fn(),
  replacement: { enabled: false },
  read: vi.fn(async (_buffer: Buffer, _offset: number, length: number) => ({
    bytesRead: Math.min(length, 317),
  })),
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal<typeof Fs>();
  return {
    ...fs,
    open: async (path: string) => {
      const handle = await fs.open(
        replacement.enabled ? join(dirname(path), 'missing.pb') : path,
        'r',
      );
      return {
        stat: async () => {
          const info = await handle.stat({ bigint: true });
          return { dev: info.dev, ino: info.ino, size: 1n, isFile: () => true };
        },
        read,
        close: async () => {
          close();
          await handle.close();
        },
      };
    },
  };
});

it('bounds reads when a descriptor grows after stat and closes the file', async () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '../../fixtures/descriptors');
  await expect(importDescriptorSet(join(root, 'complete.pb'), { roots: [root] })).rejects.toThrow(
    'Oversized descriptor',
  );
  expect(close).toHaveBeenCalledOnce();
});

it('rejects a descriptor replaced before opening', async () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '../../fixtures/descriptors');
  replacement.enabled = true;
  try {
    await expect(importDescriptorSet(join(root, 'complete.pb'), { roots: [root] })).rejects.toThrow(
      'Descriptor changed while opening',
    );
  } finally {
    replacement.enabled = false;
  }
});
