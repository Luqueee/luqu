import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import { generateClients } from '../../artifacts';
import { importDescriptorSet } from '../../sources';
import type { SourceContext } from '../../sources/core';

async function descriptorBytes(path: string, signal: AbortSignal): Promise<Buffer> {
  const maximum = 1_048_576;
  const chunks: Buffer[] = [];
  let size = 0;
  const stream: AsyncIterable<unknown> = createReadStream(path, { end: maximum, signal });
  for await (const chunk of stream) {
    if (!Buffer.isBuffer(chunk)) throw new Error('Invalid descriptor stream');
    size += chunk.length;
    if (size > maximum) throw new Error('Oversized descriptor');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function descriptorSource(source: unknown): { path: string; methods?: readonly string[] } {
  if (
    typeof source !== 'object' ||
    source === null ||
    !('path' in source) ||
    typeof source.path !== 'string'
  )
    throw new Error('Descriptor source requires a path');
  const methods = 'methods' in source ? source.methods : undefined;
  if (
    methods !== undefined &&
    (!Array.isArray(methods) || !methods.every((item) => typeof item === 'string'))
  )
    throw new Error('Descriptor methods must be an array of method names');
  return { path: source.path, ...(methods === undefined ? {} : { methods }) };
}

export const descriptorAdapter = {
  kind: 'descriptor',
  async plan(source: unknown, context: SourceContext) {
    const { path: sourcePath, methods } = descriptorSource(source);
    const path = resolve(context.cwd, sourcePath);
    context.signal.throwIfAborted();
    const contract = await importDescriptorSet(path, {
      roots: [context.cwd],
      ...(methods === undefined ? {} : { methods }),
    });
    const selected = methods === undefined ? undefined : new Set(methods);
    const services =
      selected === undefined
        ? contract.services
        : contract.services.map((service) => ({
            ...service,
            methods: service.methods.filter((method) => selected.has(method.fullName)),
          }));
    const bytes = await descriptorBytes(path, context.signal);
    return generateClients({ ...contract, services }, bytes);
  },
};
