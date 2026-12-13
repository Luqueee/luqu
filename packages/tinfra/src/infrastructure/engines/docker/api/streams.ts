import { Readable } from 'node:stream';

export function demux(buffer: Buffer): { readonly stdout: string; readonly combined: string } {
  const stdout: Buffer[] = [];
  const combined: Buffer[] = [];
  let offset = 0;
  while (offset < buffer.length) {
    if (offset + 8 > buffer.length) throw new Error('Invalid Docker stream header');
    const stream = buffer[offset];
    const end = offset + 8 + buffer.readUInt32BE(offset + 4);
    if (end > buffer.length) throw new Error('Invalid Docker stream frame');
    const payload = buffer.subarray(offset + 8, end);
    if (stream === 1) stdout.push(payload);
    if (stream === 1 || stream === 2) combined.push(payload);
    offset = end;
  }
  return { stdout: Buffer.concat(stdout).toString(), combined: Buffer.concat(combined).toString() };
}

export async function collect(
  stream: NodeJS.ReadableStream,
  signal?: AbortSignal,
): Promise<Buffer> {
  if (!(stream instanceof Readable)) throw new Error('Invalid Docker stream');
  const abort = () => stream.destroy();
  signal?.throwIfAborted();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      if (!Buffer.isBuffer(chunk)) throw new Error('Invalid Docker stream chunk');
      chunks.push(chunk);
    }
    signal?.throwIfAborted();
    return Buffer.concat(chunks);
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}
