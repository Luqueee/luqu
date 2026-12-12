/** Daemon connection for the `api` transport. Without options the adapter honors DOCKER_HOST and the default socket. */
export interface ContainerConnection {
  /** Unix socket or named pipe of the daemon; use instead of `host`. */
  readonly socketPath?: string;
  /** Hostname of a remote daemon. */
  readonly host?: string;
  /** Port of a remote daemon. */
  readonly port?: number;
  /** Scheme for a remote daemon. */
  readonly protocol?: 'http' | 'https';
}
