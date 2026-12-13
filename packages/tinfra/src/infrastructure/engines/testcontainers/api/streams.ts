export function demux(buffer: Buffer): { combined: string } {
  const chunks: Buffer[] = [];
  let offset = 0;
  while (offset < buffer.length) {
    if (offset + 8 > buffer.length) throw new Error('Invalid Docker stream header');
    const stream = buffer[offset];
    const end = offset + 8 + buffer.readUInt32BE(offset + 4);
    if (end > buffer.length) throw new Error('Invalid Docker stream frame');
    if (stream === 1 || stream === 2) chunks.push(buffer.subarray(offset + 8, end));
    offset = end;
  }
  return { combined: Buffer.concat(chunks).toString() };
}
