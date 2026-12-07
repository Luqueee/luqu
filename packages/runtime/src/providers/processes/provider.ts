import { Effect, Result } from 'effect';
import type { Lease, Provider } from '../../resources';
import { spawnService, stopService } from './child';
import type { OwnedChild } from './child';
import type { ProcessConfig } from './model';
import { fillPort, freePort, wantsPort } from './port';
import { waitForReady, waitStarted } from './readiness';

type Context = { readonly id: string };

/** Runs an effect that may fail and rethrows its failure, or the abort reason when `signal` fired. */
async function settle<A>(program: Effect.Effect<A, unknown>, signal: AbortSignal): Promise<A> {
  const outcome = await Effect.runPromise(Effect.result(program), { signal }).catch(
    (error: unknown) => {
      if (signal.aborted) throw signal.reason;
      throw error;
    },
  );
  if (Result.isFailure(outcome)) throw outcome.failure;
  return outcome.success;
}

async function release(child: OwnedChild): Promise<void> {
  await settle(stopService(child), new AbortController().signal);
}

/** The process, with `{port}` replaced by a free loopback port when the service asks for one. */
async function launch(config: ProcessConfig, inputs: Readonly<Record<string, string>>) {
  const port = wantsPort([...config.command, ...Object.values(inputs)])
    ? await freePort()
    : undefined;
  if (port !== undefined) config.observe?.port?.(port);
  if (port === undefined) return { port, child: spawnService({ ...config, env: inputs }) };
  const env = Object.fromEntries(
    Object.entries(inputs).map(([key, value]) => [key, fillPort(value, port)]),
  );
  const command = config.command.map((part) => fillPort(part, port));
  return { port, child: spawnService({ ...config, command, env }) };
}

function lease<O extends Record<string, string>>(
  child: OwnedChild,
  outputs: O,
  ready: (signal: AbortSignal) => Promise<void>,
): Lease<O> {
  return {
    outputs,
    failed: child.stopped.then((error) => {
      throw error;
    }),
    ready: ({ signal }) => ready(signal),
    release: () => release(child),
  };
}

export const processProvider: Provider<ProcessConfig, { url: string }> = {
  kind: 'process',
  ownership: 'owned',
  outputs: ['url'],
  async acquire(config, inputs, context: Context) {
    const { child, port } = await launch(config, inputs);
    const outputs = { url: '' };
    return lease(child, outputs, async (signal) => {
      const { ready } = config;
      if (ready.type === 'started') throw new Error('A service with a port needs a probe');
      outputs.url = await settle(waitForReady(child, ready, { name: context.id, port }), signal);
    });
  },
};

/** A process that never listens: no `url`, ready once it has stayed alive. */
export const startedProvider: Provider<ProcessConfig, Record<string, never>> = {
  kind: 'process',
  ownership: 'owned',
  outputs: [],
  async acquire(config, inputs) {
    const { child } = await launch(config, inputs);
    return lease(child, {}, async (signal) => {
      const { ready } = config;
      if (ready.type !== 'started') throw new Error('A service without a port needs `started`');
      await settle(waitStarted(child, ready), signal);
    });
  },
};
