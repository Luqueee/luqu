import type { NestletClient } from '@nestlet/client';
import { readFile } from 'node:fs/promises';
import { Effect } from 'effect';
import { z } from 'zod';

const hostInput = z.strictObject({
  executable: z.string(),
  assets: z.strictObject({
    kernel: z.string(),
    initramfs: z.string(),
    bootImage: z.string(),
    blankDisk: z.string(),
    cacheDir: z.string(),
    qemu: z.string().optional(),
    qemuImg: z.string().optional(),
    mkfsExt4: z.string().optional(),
  }),
  images: z.record(z.string(), z.string()),
});

export function nestletConnector(inputPath: string): () => Promise<NestletClient> {
  return () =>
    Effect.runPromise(
      Effect.tryPromise(async (signal) => {
        const input = await readFile(inputPath, { encoding: 'utf8', signal });
        const { executable, assets, images } = hostInput.parse(JSON.parse(input));
        const { qemu, qemuImg, mkfsExt4, ...requiredAssets } = assets;
        // The optional KVM package is not installed for the local-process run.
        const { createNestletClient } = await import('@nestlet/client');
        return createNestletClient({
          host: {
            executable,
            images,
            assets: {
              ...requiredAssets,
              ...(qemu === undefined ? {} : { qemu }),
              ...(qemuImg === undefined ? {} : { qemuImg }),
              ...(mkfsExt4 === undefined ? {} : { mkfsExt4 }),
            },
          },
        });
      }),
    );
}
