import { readFile } from 'node:fs/promises';
import type * as NestletSdk from 'nestlet';
import type { NestletClientOptions } from 'nestlet';
import type { WorkspaceInstance, WorkspaceRuntime } from '../runtime';

/** What Nestlet needs to start one workspace: image, command, guest port and environment. */
export interface NestletWorkspace {
  /** Image of the host's `images` configuration the machine boots. */
  readonly imageId: string;
  /** Command and arguments of the workload; the image's default command runs when omitted. */
  readonly argv?: readonly string[];
  /** Port the service listens on inside the machine; the host forwards it to its loopback. */
  readonly guestTcpPort: number;
  /** Environment variables of the workload; they travel in the request, so they are not secret. */
  readonly env?: Readonly<Record<string, string>>;
}

/** The host cannot start a workspace: it lacks a capability the forwarded port needs. */
export class NestletCapabilityError extends Error {
  readonly capability: 'nat' | 'tcp_forward';

  constructor(capability: 'nat' | 'tcp_forward') {
    super(`The Nestlet host does not support "${capability}", which workspaces need`);
    this.name = 'NestletCapabilityError';
    this.capability = capability;
  }
}

/** The host description: executable, assets and images, as the Nestlet client takes it. */
type NestletHost = Extract<NestletClientOptions, { host: unknown }>['host'];

function isHost(value: unknown): value is NestletHost {
  return (
    typeof value === 'object' &&
    value !== null &&
    ['executable', 'backend', 'images', 'system'].every((field) => field in value)
  );
}

async function resolveOptions(
  source: NestletClientOptions | string,
): Promise<NestletClientOptions> {
  if (typeof source !== 'string') return source;
  const host: unknown = JSON.parse(await readFile(source, 'utf8'));
  // The client validates every asset and image path when the host starts.
  if (!isHost(host)) throw new Error(`Invalid Nestlet host file "${source}"`);
  return { host };
}

type Sdk = typeof NestletSdk;
type Machines = ReturnType<Sdk['createNestletClient']>['machines'];
type Machine = Awaited<ReturnType<Machines['createMachine']>>;

async function loadSdk(): Promise<Sdk> {
  try {
    // The optional client must not be loaded when importing the workspaces package.
    return await import('nestlet');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND')
      throw new Error('Missing optional dependency "nestlet"; install version 0.3.0', {
        cause: error,
      });
    throw error;
  }
}

async function requireCapabilities(machines: Machines): Promise<void> {
  const capabilities = await machines.negotiate();
  if (!capabilities.natNetwork) throw new NestletCapabilityError('nat');
  if (!capabilities.tcpForward) throw new NestletCapabilityError('tcp_forward');
}

async function runWorkload(
  machine: Machine,
  { argv, env = {} }: NestletWorkspace,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const workload = await machine.startWorkload({
    ...(argv?.length ? { argv } : { imageDefault: true }),
    env: Object.entries(env).map(([key, value]) => ({ key, value })),
  });
  if (workload.state === 'failed' || workload.state === 'exited')
    throw new Error(
      `Nestlet workload ${workload.state}: ${workload.failure ?? `exit ${workload.exit?.code}`}`,
    );
}

async function startMachine(
  { Network }: Sdk,
  machines: Machines,
  spec: NestletWorkspace,
  signal: AbortSignal,
): Promise<WorkspaceInstance> {
  await requireCapabilities(machines);
  signal.throwIfAborted();
  // The machine lives as long as the client is open; there is no lease to renew.
  const machine = await machines.createMachine({
    configuredImageId: spec.imageId,
    network: Network.nat(),
    guestTcpPort: spec.guestTcpPort,
  });
  try {
    await runWorkload(machine, spec, signal);
  } catch (error) {
    await machine.destroy();
    throw error;
  }
  return {
    release: () => machine.destroy(),
    async ready() {
      const { forward } = machine;
      if (!forward) throw new Error('Nestlet published no forward for the workspace');
      return { url: `http://${forward.address}:${forward.port}` };
    },
  };
}

/**
 * Runs workspaces in Nestlet microVMs, as machines of its TypeScript client.
 *
 * Install `nestlet` 0.3.0 next to Tinfra; it is loaded only when a workspace starts. The host
 * must serve machines (its `system` configuration) and offer the `nat` and `tcp_forward`
 * capabilities; otherwise starting a workspace fails with {@link NestletCapabilityError}.
 *
 * @param source - A Nestlet host to launch or the socket of one that is already running, or
 * the path of a JSON file holding the host's `executable`, `assets`, `backend`, `images` and
 * `system`; the file is read when the first workspace starts, not when the project loads.
 * @returns A runtime for {@link workspaces}.
 */
export function nestlet(source: NestletClientOptions | string): WorkspaceRuntime<NestletWorkspace> {
  return {
    kind: 'nestlet',
    async connect() {
      const sdk = await loadSdk();
      const client = sdk.createNestletClient(await resolveOptions(source));
      return {
        // Closing the client destroys any machine it still owns.
        close: () => client.close(),
        acquire: (spec, { signal }) => startMachine(sdk, client.machines, spec, signal),
      };
    },
  };
}
