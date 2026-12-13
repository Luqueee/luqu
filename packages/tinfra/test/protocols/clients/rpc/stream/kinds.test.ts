import { expect, it } from 'vitest';
import { grpc } from '../../../../../src/protocols/clients/rpc';
import { collect, count, echo, peer, sum } from './fixture';

async function withPeer<T>(
  use: (client: ReturnType<typeof grpc.client>) => Promise<T>,
  seen?: (values: string[]) => void,
) {
  const server = await peer();
  await using client = grpc.client({ baseUrl: server.address, security: { kind: 'insecure' } });
  try {
    return await use(client);
  } finally {
    seen?.(server.seen);
    await server.close();
  }
}

it('reads a server stream to its end and reports an OK status', async () => {
  await withPeer(async (client) => {
    const stream = client.bind(count).open({ value: 3n }, { metadata: { 'x-bot-id': ['bot-1'] } });
    expect(await collect(stream)).toEqual([1n, 2n, 3n]);
    const end = await stream.done;
    expect(end.status.code).toBe(0);
  });
});

it('sends a client stream and resolves with the single response', async () => {
  await withPeer(async (client) => {
    const stream = client.bind(sum).open();
    await stream.send({ value: 4n });
    await stream.send({ value: 5n });
    await stream.send({ value: 6n });
    expect((await stream.finish()).value).toBe(15n);
  });
});

it('answers each message of a bidirectional stream and ends when the sender half-closes', async () => {
  const seen: string[] = [];
  await withPeer(
    async (client) => {
      const stream = client.bind(echo).open({ metadata: { 'x-bot-id': ['bot-42'] } });
      const reading = collect(stream);
      await stream.send({ value: 1n });
      await stream.send({ value: 2n });
      await stream.end();
      expect(await reading).toEqual([1001n, 1002n]);
      expect((await stream.done).status.code).toBe(0);
    },
    (values) => seen.push(...values),
  );
  expect(seen).toEqual(['bot-42']);
});

it('opens independent calls on one client and refuses calls after it is disposed', async () => {
  const server = await peer();
  try {
    const client = grpc.client({ baseUrl: server.address, security: { kind: 'insecure' } });
    const first = client.bind(count).open({ value: 2n });
    const second = client.bind(count).open({ value: 3n });
    const [a, b] = await Promise.all([collect(first), collect(second)]);
    expect([a.length, b.length]).toEqual([2, 3]);
    await client[Symbol.asyncDispose]();
    expect(() => client.bind(count).open({ value: 1n })).toThrow('Client has been disposed');
  } finally {
    await server.close();
  }
});
