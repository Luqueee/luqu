import type { ContainerConnection } from './api';

export type { ContainerConnection };

/** Default: runs the `docker` binary, no dependencies. */
interface CliOptions {
  readonly via?: 'cli';
  /** Path or name of the executable; default `docker`. */
  readonly binary?: string;
  readonly reaper?: boolean;
}

/** Docker Engine API through a socket; needs the optional `dockerode` peer. */
interface ApiOptions {
  readonly via: 'api';
  /** Where the daemon is; default is `DOCKER_HOST` or the default socket. */
  readonly connection?: ContainerConnection;
  readonly reaper?: boolean;
}

/** `via` chooses how Luqu talks to Docker; the platform is always Docker. */
export type DockerOptions = CliOptions | ApiOptions;
