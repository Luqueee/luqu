import type { WorkspaceInstance, WorkspaceRuntime } from '../runtime';
import { openTunnel, remote } from './ssh';

/** What a Docker host needs to start one workspace: an image, its command, and its port. */
export interface SshDockerWorkspace {
  /** Image reference the host's Docker pulls and runs. */
  readonly image: string;
  /** Command and arguments that replace the image's default. */
  readonly command?: readonly string[];
  /** Port the service listens on inside the container. */
  readonly port: number;
  /** Environment variables of the container; they travel as arguments, so they are not secret. */
  readonly env?: Readonly<Record<string, string>>;
}

export interface SshDockerOptions {
  /** The ssh executable. Defaults to `ssh`. */
  readonly ssh?: string;
}

/** Marks the containers this runtime starts, to find any a crash left behind. */
const label = 'tinfra.workspace=ssh-docker';
const removalMs = 30_000;

function containerArguments({ image, command = [], port, env = {} }: SshDockerWorkspace): string[] {
  const variables = Object.entries(env).flatMap(([name, value]) => ['-e', `${name}=${value}`]);
  return [
    'docker',
    'run',
    '-d',
    '--rm',
    '--label',
    label,
    '-p',
    `127.0.0.1::${port}`,
    ...variables,
    image,
    ...command,
  ];
}

function remotePort(mapping: string): number {
  const match = /:(\d+)$/.exec(mapping.split('\n')[0] ?? '');
  if (!match?.[1]) throw new Error(`Docker reported an unexpected port mapping "${mapping}"`);
  return Number(match[1]);
}

/** Removes a container after a failed start, keeping that failure when the removal fails too. */
async function discard(
  error: unknown,
  remove: () => Promise<unknown>,
  message: string,
): Promise<unknown> {
  try {
    await remove();
    return error;
  } catch (cleanup) {
    return new AggregateError([error, cleanup], message);
  }
}

async function start(
  ssh: string,
  host: string,
  spec: SshDockerWorkspace,
  signal: AbortSignal,
): Promise<WorkspaceInstance> {
  signal.throwIfAborted();
  const id = await remote(ssh, host, containerArguments(spec), signal);
  const remove = () =>
    remote(ssh, host, ['docker', 'rm', '-f', id], AbortSignal.timeout(removalMs));
  try {
    const mapping = await remote(ssh, host, ['docker', 'port', id, `${spec.port}/tcp`], signal);
    const tunnel = await openTunnel(ssh, host, remotePort(mapping));
    return {
      failed: tunnel.failed,
      ready: async () => ({ url: `http://127.0.0.1:${tunnel.port}` }),
      async release() {
        await tunnel.close();
        await remove();
      },
    };
  } catch (error) {
    throw await discard(
      error,
      remove,
      `Failed to start the workspace on "${host}" and to remove container ${id}`,
    );
  }
}

/**
 * Runs workspaces as containers on the Docker engine of a host reached over SSH. The container
 * publishes its port on the host's loopback and an SSH tunnel forwards it to a free local port,
 * so the endpoint is a plain loopback URL and nothing is exposed on the network.
 *
 * It needs only the `ssh` command and key-based access that works without prompts: the host is
 * whatever `ssh <host>` resolves, so an alias, user and jump host from your SSH configuration all
 * apply. The user on the host must be able to run `docker`.
 *
 * @param host - What `ssh` takes as a destination, for example `deploy@lab.example` or an alias.
 * @param options - The ssh executable.
 * @returns A runtime for {@link workspaces}.
 */
export function sshDocker(
  host: string,
  options: SshDockerOptions = {},
): WorkspaceRuntime<SshDockerWorkspace> {
  if (host === '' || host.startsWith('-')) throw new Error(`Invalid SSH host "${host}"`);
  const ssh = options.ssh ?? 'ssh';
  return {
    kind: 'ssh-docker',
    async connect() {
      return {
        close: async () => {},
        acquire: (spec, { signal }) => start(ssh, host, spec, signal),
      };
    },
  };
}
