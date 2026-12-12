const defaultSocket = '/var/run/docker.sock';

/**
 * The socket of the local Docker daemon, as the reaper container must mount it.
 *
 * @throws If the daemon is remote or not on a Unix socket, which a bind mount cannot reach.
 */
export function dockerSocket(connection?: {
  readonly socketPath?: string;
  readonly host?: string;
}): string {
  if (connection?.socketPath !== undefined) return connection.socketPath;
  if (connection?.host !== undefined)
    throw new Error(`The Docker daemon at ${connection.host} is remote`);
  const host = process.env.DOCKER_HOST;
  if (host === undefined || host === '') return defaultSocket;
  if (host.startsWith('unix://')) return host.slice('unix://'.length);
  throw new Error(`DOCKER_HOST=${host} is not a Unix socket`);
}
