import { expect, it } from 'vitest';
import { StreamCallError, grpc } from '../../../../../src/protocols/clients/rpc';
import { collect, count, echo, peer, sum } from './fixture';

const CANCELLED = 1;
const DEADLINE_EXCEEDED = 4;
const INVALID_ARGUMENT = 3;
const FAILED_PRECONDITION = 9;

async function open() {
  const server = await peer();
  const client = grpc.client({ baseUrl: server.address, security: { kind: 'insecure' } });
  const close = async () => {
    await client[Symbol.asyncDispose]();
    await server.close();
  };
  return { client, server, close };
}

async function failure(run: () => Promise<unknown>): Promise<StreamCallError> {
  const error: unknown = await run().then(
    () => undefined,
    (cause: unknown) => cause,
  );
  if (!(error instanceof StreamCallError)) throw new Error('expected a StreamCallError');
  return error;
}

it('throws the status of a failed server stream when it is read', async () => {
  const { client, close } = await open();
  try {
    const stream = client.bind(count).open({ value: -1n });
    const error = await failure(() => collect(stream));
    expect(error.status).toEqual({ code: INVALID_ARGUMENT, message: 'negative count' });
    expect((await stream.done).status.code).toBe(INVALID_ARGUMENT);
  } finally {
    await close();
  }
});

it('ends iteration quietly when the caller cancels, and reports CANCELLED as the status', async () => {
  const { client, server, close } = await open();
  try {
    const stream = client.bind(count).open({ value: 0n });
    let received = 0;
    for await (const message of stream) {
      expect(message).toBeDefined();
      received += 1;
      stream.cancel();
    }
    expect(received).toBe(1);
    expect((await stream.done).status.code).toBe(CANCELLED);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(server.cancelled()).toBe(1);
  } finally {
    await close();
  }
});

it('cancels on an abort signal, also one that was already aborted', async () => {
  const { client, close } = await open();
  try {
    const controller = new AbortController();
    const live = client.bind(count).open({ value: 0n }, { signal: controller.signal });
    setTimeout(() => controller.abort(), 50);
    await collect(live);
    expect((await live.done).status.code).toBe(CANCELLED);
    const aborted = client.bind(count).open({ value: 0n }, { signal: AbortSignal.abort() });
    await collect(aborted);
    expect((await aborted.done).status.code).toBe(CANCELLED);
  } finally {
    await close();
  }
});

it('applies the deadline to the whole stream', async () => {
  const { client, close } = await open();
  try {
    const stream = client.bind(count).open({ value: 0n }, { timeoutMs: 100 });
    const error = await failure(() => collect(stream));
    expect(error.status.code).toBe(DEADLINE_EXCEEDED);
  } finally {
    await close();
  }
});

it('rejects finish() with the status the server chose, and with CANCELLED after a cancel', async () => {
  const { client, close } = await open();
  try {
    const bad = client.bind(sum).open();
    await bad.send({ value: -1n });
    const error = await failure(() => bad.finish());
    expect(error.status).toEqual({ code: FAILED_PRECONDITION, message: 'bad value' });

    const abandoned = client.bind(sum).open();
    await abandoned.send({ value: 1n });
    abandoned.cancel();
    expect((await failure(() => abandoned.finish())).status.code).toBe(CANCELLED);
  } finally {
    await close();
  }
});

it('does not leave an unhandled error when a call is cancelled and never read', async () => {
  const { client, close } = await open();
  const unhandled: unknown[] = [];
  const record = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', record);
  process.on('uncaughtException', record);
  try {
    client.bind(sum).open().cancel();
    client.bind(echo).open().cancel();
    client.bind(count).open({ value: 0n }).cancel();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(unhandled).toEqual([]);
  } finally {
    process.off('unhandledRejection', record);
    process.off('uncaughtException', record);
    await close();
  }
});

it('cancels and waits for the end when disposed, and refuses sends afterwards', async () => {
  const { client, close } = await open();
  try {
    const stream = client.bind(echo).open();
    await stream.send({ value: 1n });
    await stream[Symbol.asyncDispose]();
    expect((await stream.done).status.code).toBe(CANCELLED);
    await expect(stream.send({ value: 2n })).rejects.toThrow();
  } finally {
    await close();
  }
});
