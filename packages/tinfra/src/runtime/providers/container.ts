import type { Resource } from '../resources';
import { provider } from './container-provider';
import type { ContainerOptions, ContainerOutputs } from './container-options';

const reserved = ['host', 'port', 'address'];

/**
 * A container that Tinfra starts for the session and removes afterwards.
 *
 * It needs the `containers` capability (`tinfra.use(docker())`, or `capabilities.containers` in
 * `withSession`); without it the session fails with a message that says so. The container is
 * labelled with `tinfra.session` and `tinfra.resource`, and removed even when the session fails.
 *
 * @typeParam Extra - Names of the extra outputs declared in `expose`.
 * @param options - Image or Dockerfile build, published port, environment, readiness and derived outputs.
 * @returns A resource with the outputs `host`, `port`, `address` and one per `expose` key.
 * @throws If an `expose` key is reserved, `hostPort` is set without `port`, or not exactly one of
 * `image` and `build` is given.
 * @remarks Pinned host ports collide across concurrent sessions; the default random port does not.
 * @example
 * ```ts
 * const redis = container({
 *   image: 'redis:7',
 *   port: 6379,
 *   ready: { type: 'exec', command: ['redis-cli', 'ping'] },
 *   expose: { url: ({ host, port }) => `redis://${host}:${port}` },
 * });
 * // The project's own application, built from its Dockerfile:
 * container({ build: { context: '.' }, port: 3000, ready: { type: 'http', path: '/health' } });
 * ```
 */
export function container<const Extra extends string = never>(
  options: ContainerOptions<Extra>,
): Resource<ContainerOutputs<Extra>>;
export function container(options: ContainerOptions): Resource {
  if ((options.image === undefined) === (options.build === undefined))
    throw new Error('A container needs exactly one of image and build');
  if (options.build !== undefined && options.pull !== undefined)
    throw new Error('pull applies to an image, not to build');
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
