import { expect, it } from 'vitest';
import { grpc } from '../../../../../src/protocols/clients/rpc';
import { collect, registry } from './fixture';

interface Number {
  value: bigint;
}

it('finds a method by its wire name, and the typed handle serves and calls without casts', async () => {
  const double = grpc.unary<Number, Number>(registry, 'fixture.stream.Counter/Double');
  const count = grpc.serverStream<Number, Number>(registry, 'fixture.stream.Counter/Count');
  await using peer = await grpc.serve([
    grpc.handle(double, (request) => ({ value: request.value * 2n })),
    grpc.handle(count, async (request, stream) => {
      for (let value = 1n; value <= request.value; value++) await stream.send({ value });
    }),
  ]);
  await using client = grpc.client({ baseUrl: peer.address, security: { kind: 'insecure' } });
  const reply = await client.bind(double).call({ value: 4n });
  const doubled: bigint = reply.value;
  expect(doubled).toBe(8n);
  expect(await collect(client.bind(count).open({ value: 2n }))).toEqual([1n, 2n]);
});

it('says what is wrong when the name or the kind does not match', () => {
  expect(() => grpc.unary(registry, 'Double')).toThrow('package.Service/Method');
  expect(() => grpc.unary(registry, 'fixture.stream.Missing/Double')).toThrow('Service not found');
  expect(() => grpc.unary(registry, 'fixture.stream.Counter/Nope')).toThrow('Method not found');
  expect(() => grpc.unary(registry, 'fixture.stream.Counter/Count')).toThrow(
    'is server_streaming, not unary',
  );
  expect(() => grpc.bidiStream(registry, 'fixture.stream.Counter/Double')).toThrow(
    'is unary, not bidi_streaming',
  );
});
