import { readFileSync } from 'node:fs';
import type { NestletClientOptions } from '@nestlet/client';
import { z } from 'zod';

const hostInput = z.strictObject({
  executable: z.string(),
  assets: z.strictObject({
    kernel: z.string(),
    initramfs: z.string(),
    bootImage: z.string(),
    blankDisk: z.string(),
    cacheDir: z.string(),
    qemu: z.string().exactOptional(),
    qemuImg: z.string().exactOptional(),
    mkfsExt4: z.string().exactOptional(),
  }),
  images: z.record(z.string(), z.string()),
});

/** Reads the Nestlet host description that the KVM setup in the README writes. */
export function nestletHost(inputPath: string): NestletClientOptions {
  return { host: hostInput.parse(JSON.parse(readFileSync(inputPath, 'utf8'))) };
}
