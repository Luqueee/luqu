import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http2';
import type { ServerHttp2Stream } from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileRegistry, fromBinary } from '@bufbuild/protobuf';
import type { DescMethod, DescMethodUnary } from '@bufbuild/protobuf';
import { FileDescriptorSetSchema } from '@bufbuild/protobuf/wkt';
import { expect, it } from 'vitest';
import { grpc } from '../../../../../src/protocols/clients/rpc';

const bytes = await readFile(
  new URL('../../../../sources/compiler/fixtures/descriptors/complete.pb', import.meta.url),
);
function isGet(candidate: DescMethod): candidate is DescMethodUnary {
  return candidate.name === 'Get' && candidate.methodKind === 'unary';
}

const method = createFileRegistry(fromBinary(FileDescriptorSetSchema, bytes))
  .getService('fixture.Tree')
  ?.methods.find(isGet);
if (!method) throw new Error('Missing fixture method');

it('rejects invalid Unix endpoint configurations at runtime', () => {
  for (const options of [
    { socketPath: 'relative.sock', security: { kind: 'insecure' } },
    {
      socketPath: '/tmp/tinfra.sock',
      baseUrl: 'http://localhost:5000',
      security: { kind: 'insecure' },
    },
    { socketPath: '/tmp/tinfra.sock', security: { kind: 'tls' } },
  ]) {
    expect(() => {
      Reflect.apply(grpc.client, undefined, [options]);
    }).toThrow();
  }
});

it('preserves local unary semantics or rejects Unix transport on Windows', async () => {
  if (process.platform === 'win32') {
    expect(() =>
      grpc.client({ socketPath: '/private/rpc.sock', security: { kind: 'insecure' } }),
    ).toThrow('not supported on Windows');
    return;
  }
  const directory = await mkdtemp(join(tmpdir(), 'tinfra-grpc-'));
  const socketPath = join(directory, 'rpc.sock');
  const instance = createServer();
  let mode: 'ok' | 'failure' | 'unavailable' | 'slow' = 'ok';
  let requests = 0;
  instance.on('stream', (stream: ServerHttp2Stream) => {
    requests++;
    stream.on('error', () => {});
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => {
      stream.respond(
        { ':status': 200, 'content-type': 'application/grpc' },
        { waitForTrailers: true },
      );
      if (mode === 'slow') return;
      const status = mode === 'failure' ? '3' : mode === 'unavailable' ? '14' : '0';
      stream.on('wantTrailers', () => stream.sendTrailers({ 'grpc-status': status }));
      if (mode === 'ok') stream.write(Buffer.concat(chunks));
      stream.end();
    });
  });
  const listening = once(instance, 'listening');
  instance.listen(socketPath);
  await listening;
  const client = grpc.client({ socketPath, security: { kind: 'insecure' } });
  try {
    const unary = client.bind(method);
    const input = { value: -9223372036854775808n, limit: 18446744073709551615n };
    const result = await unary.result(input, { timeoutMs: 1_000 });
    expect(result.status.code).toBe(0);
    expect(result.data).toMatchObject(input);

    mode = 'failure';
    expect((await unary.result({}, { timeoutMs: 1_000 })).status.code).toBe(3);
    await expect(unary.call({}, { timeoutMs: 1_000 })).rejects.toMatchObject({
      result: { status: { code: 3 } },
    });

    mode = 'unavailable';
    const before = requests;
    expect((await unary.result({}, { timeoutMs: 1_000 })).status.code).toBe(14);
    expect(requests - before).toBe(1);

    mode = 'slow';
    expect((await unary.result({}, { timeoutMs: 100 })).status.code).toBe(4);
    const controller = new AbortController();
    const started = once(instance, 'stream');
    const pending = unary.result({}, { signal: controller.signal, timeoutMs: 1_000 });
    await Promise.race([
      started,
      pending.then(() => {
        throw new Error('RPC settled before the Unix server saw it');
      }),
    ]);
    controller.abort();
    expect((await pending).status.code).toBe(1);

    await client[Symbol.asyncDispose]();
    await expect(unary.result({})).rejects.toThrow('disposed');
    await expect(unary.call({})).rejects.toThrow('disposed');
  } finally {
    await client[Symbol.asyncDispose]();
    const closed = once(instance, 'close');
    instance.close();
    await closed;
    await rm(directory, { recursive: true, force: true });
  }
});
