import type { BuildSpec, ContainerSpec } from '../containers';
import type { Input } from '../resources';
import type { Ready } from './readiness';

/** Where a published container port is reachable from the test process. */
export interface Address {
  readonly host: string;
  readonly port: number;
}

interface ContainerCommon<Extra extends string> {
  /** Image pull policy for `image`; defaults to `missing`. Not allowed with `build`. */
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
  readonly env?: Readonly<Record<string, Input>>;
  /** Overrides the image command. */
  readonly command?: readonly string[];
  /** Readiness probe; defaults to TCP with a 30 second timeout. */
  readonly ready?: Ready;
  /**
   * Work to do once the probe passes and before anything depends on the container: migrations, a
   * seed. A failure fails the resource, with the container removed.
   */
  readonly afterReady?: (
    outputs: Readonly<Record<string, string>>,
    context: { readonly signal: AbortSignal },
  ) => Promise<void>;
  /** Extra outputs derived from the published address, such as a connection URL. */
  readonly expose?: Readonly<Record<Extra, (address: Address) => string>>;
}

/**
 * What a container resource runs: an image that exists, or one the project builds from its own
 * Dockerfile; exactly one of `image` and `build`.
 */
export type ContainerOptions<Extra extends string = string> = ContainerCommon<Extra> &
  (
    | {
        /** Image reference, pulled when it is not present. */
        readonly image: string;
        readonly build?: never;
      }
    | {
        /**
         * Builds the image from a Dockerfile before the container starts (see `BuildSpec`); a
         * relative `context` is resolved against the working directory. The build is not part of
         * the readiness timeout.
         */
        readonly build: BuildSpec;
        readonly image?: never;
      }
  );

/** The outputs of a container resource: the built-in ones plus the keys of `expose`. */
export type ContainerOutputs<Extra extends string = string> = {
  /** Where the published port is reachable. */
  readonly host: string;
  /** The published host port, as a string. */
  readonly port: string;
  /** `host:port`. */
  readonly address: string;
} & { readonly [K in Extra]: string };
