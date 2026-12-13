import { Effect, Result } from 'effect';
import type { Lease, Provider } from '../../resources';
import { spawnService, stopService } from './child';
import type { OwnedChild } from './child';
import type { ProcessConfig } from './model';
import { checkPort, fillPort, freePort, wantsPort } from './port';
import { waitForReady, waitStarted } from './readiness';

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

async function resolvePort(config: ProcessConfig, placeholder: boolean, signal: AbortSignal) {
  if (config.port !== undefined) {
    if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535)
      throw new RangeError('Service port must be an integer from 1 to 65535');
    if (config.ready.type === 'started')
      throw new Error('A fixed port requires HTTP or TCP readiness');
    if (placeholder) throw new Error('A fixed port cannot be combined with {port}');
    await settle(checkPort(config.port), signal);
    return config.port;
  }
  return placeholder ? await freePort() : undefined;
}

/** Resolves and checks the port before spawning. */
async function launch(
  config: ProcessConfig,
  inputs: Readonly<Record<string, string>>,
  signal: AbortSignal,
) {
  const placeholder = wantsPort([...config.command, ...Object.values(inputs)]);
  const port = await resolvePort(config, placeholder, signal);
  signal.throwIfAborted();
  if (port !== undefined) config.observe?.port?.(port);
  signal.throwIfAborted();
  if (port === undefined || !placeholder)
    return { port, child: spawnService({ ...config, env: inputs }) };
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
  async acquire(config, inputs, context) {
    const { child, port } = await launch(config, inputs, context.signal);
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
  async acquire(config, inputs, context) {
    const { child } = await launch(config, inputs, context.signal);
    return lease(child, {}, async (signal) => {
      const { ready } = config;
      if (ready.type !== 'started') throw new Error('A service without a port needs `started`');
      await settle(waitStarted(child, ready), signal);
    });
  },
};
