import { Effect, Result } from 'effect';
import { currentOwner, formatOwner, ownerLabel } from '../containers';
import type { ContainerRuntime, ContainerSpec, RunningContainer } from '../containers';
import type { Lease, Provider, Ref, Resource } from '../resources';
import { httpReady, tcpOpen, waitUntil } from './readiness';
import type { Ready } from './readiness';

/** Where a published container port is reachable from the test process. */
export interface Address {
  readonly host: string;
  readonly port: number;
}

export interface ContainerOptions<Extra extends string = string> {
  /** Image reference, pulled when it is not present. */
  readonly image: string;
  /** Image pull policy; defaults to `missing`. */
  readonly pull?: ContainerSpec['pull'];
  /** Container port to publish on 127.0.0.1; it becomes the `port` and `address` outputs. */
  readonly port?: number;
  /**
   * Host port for `port`; requires `port` to be set.
   *
   * @remarks Pinned ports collide when sessions run together; random ports avoid this.
   */
  readonly hostPort?: number;
  /** Environment of the container; values may be references to other resources. */
  readonly env?: Readonly<Record<string, string | Ref>>;
  /** Overrides the image command. */
  readonly command?: readonly string[];
  /** Readiness probe; defaults to TCP with a 30 second timeout. */
  readonly ready?: Ready;
  /** Extra outputs derived from the published address, such as a connection URL. */
  readonly expose?: Readonly<Record<Extra, (address: Address) => string>>;
}

/** The outputs of a container resource: the built-in ones plus the keys of `expose`. */
export type ContainerOutputs<Extra extends string = string> = {
  /** Where the published port is reachable. */
  readonly host: string;
  /** The published host port, as a string. */
  readonly port: string;
  /** `host:port`. */
  readonly address: string;
} & { readonly [K in Extra]: string };

const reserved = ['host', 'port', 'address'];

function lease(
  running: RunningContainer,
  details: { readonly options: ContainerOptions; readonly name: string },
  address: Address | undefined,
  outputs: Record<string, string>,
) {
  const ready: Ready = details.options.ready ?? { type: 'tcp' };
  const attempt = async (signal: AbortSignal) => {
    if (ready.type === 'exec') {
      const result = await running.exec(ready.command, { signal });
      return result.exitCode === 0 || `exec ${ready.command[0] ?? ''} exited ${result.exitCode}`;
    }
    if (!address) return `${ready.type} probe needs a published port`;
    if (ready.type === 'http')
      return httpReady(`http://${address.host}:${address.port}`, ready, signal);
    const result = await tcpOpen(address.host, address.port, signal);
    return result === true ? true : `tcp ${result}`;
  };
  const result: Lease<Record<string, string>> = {
    outputs,
    async ready({ signal }) {
      const program = waitUntil(attempt, {
        what: `"${details.name}"`,
        probe: ready.type,
        timeoutMs: ready?.timeoutMs ?? 30_000,
      });
      const outcome = await Effect.runPromise(Effect.result(program), { signal }).catch(
        (error: unknown) => {
          if (signal.aborted) throw signal.reason;
          throw error;
        },
      );
      if (Result.isFailure(outcome)) throw outcome.failure;
    },
    async release({ signal }) {
      await running.remove({ signal });
    },
  };
  return result;
}

function published(
  running: RunningContainer,
  options: ContainerOptions,
  resourceName: string,
): Lease<Record<string, string>> {
  const { image, port, expose } = options;
  const mapped = port === undefined ? undefined : running.ports[port];
  if (port !== undefined && mapped === undefined)
    throw new Error(`Container ${image} did not publish port ${port}`);
  const address = mapped === undefined ? undefined : { host: running.host, port: mapped };
  const outputs: Record<string, string> = {
    host: running.host,
    port: String(mapped ?? ''),
    address: address ? `${address.host}:${address.port}` : '',
  };
  for (const [name, build] of Object.entries(expose ?? {})) {
    if (!address) throw new Error(`Container output "${name}" needs a published port`);
    outputs[name] = build(address);
  }
  return lease(running, { options, name: resourceName }, address, outputs);
}

function startContainer(
  runtime: ContainerRuntime,
  spec: ContainerSpec,
  options: ContainerOptions,
  signal: AbortSignal,
) {
  let cleanupFailure: { cause: unknown } | undefined;
  let transferred = false;
  const program = Effect.scoped(
    Effect.gen(function* () {
      const running = yield* Effect.acquireRelease(
        Effect.tryPromise({ try: () => runtime.run(spec, { signal }), catch: (error) => error }),
        (container) =>
          transferred
            ? Effect.void
            : Effect.tryPromise({
                try: () => container.remove({ signal: AbortSignal.timeout(30_000) }),
                catch: (error) => error,
              }).pipe(
                Effect.catch((cause) =>
                  Effect.sync(() => {
                    cleanupFailure = { cause };
                  }),
                ),
              ),
      );
      const result = yield* Effect.try({
        try: () => published(running, options, spec.labels['luqu.resource'] ?? options.image),
        catch: (error) => error,
      });
      transferred = true;
      return result;
    }),
  );
  return Effect.gen(function* () {
    const outcome = yield* Effect.result(program);
    if (cleanupFailure) return yield* Effect.fail(cleanupFailure.cause);
    if (Result.isFailure(outcome)) return yield* Effect.fail(outcome.failure);
    return outcome.success;
  });
}

function provider(
  names: readonly string[],
  options: ContainerOptions,
): Provider<unknown, Record<string, string>> {
  return {
    kind: 'container',
    ownership: 'owned',
    outputs: names,
    async acquire(_config, inputs, context) {
      const runtime = context.capabilities.containers;
      if (!runtime)
        throw new Error(
          'No container platform is available: pass capabilities.containers (for example docker() from @luqu/containers)',
        );
      const { image, port, hostPort, command, pull } = options;
      const program = startContainer(
        runtime,
        {
          image,
          ...(pull === undefined ? {} : { pull }),
          env: inputs,
          ports: port === undefined ? [] : [port],
          ...(port !== undefined && hostPort !== undefined
            ? { hostPorts: { [port]: hostPort } }
            : {}),
          ...(command ? { command } : {}),
          labels: {
            'luqu.session': context.session,
            'luqu.resource': context.id,
            [ownerLabel]: formatOwner(await currentOwner()),
          },
        },
        options,
        context.signal,
      );
      let completed: { outcome: Result.Result<Lease<Record<string, string>>, unknown> } | undefined;
      const run = Effect.uninterruptible(
        Effect.gen(function* () {
          completed = { outcome: yield* Effect.result(program) };
        }),
      );
      await Effect.runPromise(run, { signal: context.signal }).catch((error: unknown) => {
        if (!completed) throw error;
      });
      if (!completed) throw new Error('Container acquisition did not produce a result');
      if (Result.isFailure(completed.outcome)) throw completed.outcome.failure;
      return completed.outcome.success;
    },
  };
}

/**
 * A container that Luqu starts for the session and removes afterwards.
 *
 * It needs the `containers` capability (`luqu.use(docker())`, or `capabilities.containers` in
 * `withSession`); without it the session fails with a message that says so. The container is
 * labelled with `luqu.session` and `luqu.resource`, and removed even when the session fails.
 *
 * @typeParam Extra - Names of the extra outputs declared in `expose`.
 * @param options - Image, published port, environment, readiness and derived outputs.
 * @returns A resource with the outputs `host`, `port`, `address` and one per `expose` key.
 * @throws If an `expose` key is reserved or `hostPort` is set without `port`.
 * @remarks Pinned host ports collide across concurrent sessions; the default random port does not.
 * @example
 * ```ts
 * const redis = container({
 *   image: 'redis:7',
 *   port: 6379,
 *   ready: { type: 'exec', command: ['redis-cli', 'ping'] },
 *   expose: { url: ({ host, port }) => `redis://${host}:${port}` },
 * });
 * ```
 */
export function container<const Extra extends string = never>(
  options: ContainerOptions<Extra>,
): Resource<ContainerOutputs<Extra>>;
export function container(options: ContainerOptions): Resource {
  if (options.hostPort !== undefined && options.port === undefined)
    throw new Error('hostPort requires port');
  const extra = Object.keys(options.expose ?? {});
  const clash = extra.find((name) => reserved.includes(name));
  if (clash) throw new Error(`Container output "${clash}" is reserved`);
  return {
    kind: 'container',
    provider: provider([...reserved, ...extra], options),
    config: options,
    inputs: options.env ?? {},
  };
}
