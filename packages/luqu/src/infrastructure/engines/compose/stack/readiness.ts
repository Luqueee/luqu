import { connect } from 'node:net';
import { Data, Effect, Result, Schedule } from 'effect';
import type { ServiceTopology } from '../../../../sources/compose/topology';

class NotReady extends Data.TaggedError('NotReady')<{
  readonly service: string;
  readonly port: number;
}> {}

function probe(port: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port, signal, timeout: 1000 });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => resolve(false));
  });
}

export async function ready(
  service: ServiceTopology,
  outputs: Record<string, string>,
  signal: AbortSignal,
): Promise<void> {
  if (service.healthcheck) return;
  for (const port of service.ports) {
    const program = Effect.gen(function* () {
      const open = yield* Effect.tryPromise({
        try: (attemptSignal) => probe(Number(outputs[`port${port}`]), attemptSignal),
        catch: () => new NotReady({ service: service.name, port }),
      });
      if (!open) yield* Effect.fail(new NotReady({ service: service.name, port }));
    }).pipe(
      Effect.retry({ schedule: Schedule.spaced(250) }),
      Effect.timeoutOrElse({
        duration: 30_000,
        orElse: () =>
          Effect.fail(
            new Error(`Compose service ${service.name} port ${port} was not ready within 30000 ms`),
          ),
      }),
    );
    const result = await Effect.runPromise(Effect.result(program), { signal });
    if (Result.isFailure(result)) throw result.failure;
  }
}
