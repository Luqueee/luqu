import { connect } from 'node:net';
import type { Socket } from 'node:net';
import type { ContainerRuntime } from '@luqu/runtime';

/** The container label the engine puts on everything it starts, and the reaper watches. */
export const processLabel = 'luqu.process';

const image = 'testcontainers/ryuk:0.14.0';

/** The connection failed before the reaper answered: it is probably not listening yet. */
class NotReady extends Error {}

interface Settle {
  readonly resolve: () => void;
  readonly reject: (cause: Error) => void;
}

function failWith(socket: Socket, settle: Settle) {
  return (cause: unknown) => {
    socket.destroy();
    settle.reject(cause instanceof Error ? cause : new Error(String(cause)));
  };
}

function onAnswer(socket: Socket, settle: Settle) {
  const fail = failWith(socket, settle);
  return (data: Buffer) => {
    if (String(data).trim() !== 'ACK')
      return fail(new Error(`The reaper answered ${JSON.stringify(String(data))}`));
    socket.removeAllListeners('close');
    socket.removeAllListeners('error');
    // Open for the whole life of the process, but never what keeps it from exiting.
    socket.unref();
    settle.resolve();
  };
}

function talk(socket: Socket, label: string, signal: AbortSignal, settle: Settle) {
  const fail = failWith(socket, settle);
  signal.addEventListener('abort', () => fail(signal.reason), { once: true });
  socket.once('error', (cause) => fail(new NotReady('The reaper is not reachable', { cause })));
  socket.once('close', () => fail(new NotReady('The reaper closed the connection')));
  socket.once('connect', () => socket.write(`label=${label}\r\n`));
  socket.once('data', onAnswer(socket, settle));
}

function attempt(host: string, port: number, label: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    talk(connect(port, host), label, signal, { resolve, reject });
  });
}

function pause(ms: number) {
  return new Promise((done) => setTimeout(done, ms));
}

/** The published port accepts connections a moment before the reaper inside listens: retry. */
async function acknowledge(
  host: string,
  port: number,
  label: string,
  signal: AbortSignal,
): Promise<void> {
  const failure = await attempt(host, port, label, signal).then(
    () => undefined,
    (error: Error) => error,
  );
  if (failure === undefined) return;
  signal.throwIfAborted();
  if (!(failure instanceof NotReady)) throw failure;
  await pause(100);
  return acknowledge(host, port, label, signal);
}

/**
 * Starts a reaper container and registers `luqu.process=<process>` with it.
 *
 * The reaper removes every container with that label once the connection this opens is gone,
 * which the operating system closes when the process dies for any reason, `kill -9` included.
 *
 * @param runtime - Starts the reaper container, which is not labelled, so it is not its own target.
 * @param options - `socket`: the Docker socket of the host to mount; `process`: the id to watch.
 * @returns Once the reaper acknowledged the label; containers started afterwards are covered.
 * @throws If the reaper cannot start or does not acknowledge; its container is removed first.
 */
export async function startReaper(
  runtime: ContainerRuntime,
  options: { readonly socket: string; readonly process: string; readonly signal: AbortSignal },
): Promise<void> {
  const { signal } = options;
  const reaper = await runtime.run(
    {
      image,
      ports: [8080],
      binds: { [options.socket]: '/var/run/docker.sock' },
      env: { RYUK_RECONNECTION_TIMEOUT: '5s' },
      autoRemove: true,
      labels: { 'luqu.reaper': '1' },
    },
    { signal },
  );
  try {
    const port = reaper.ports[8080];
    if (port === undefined) throw new Error('The reaper did not publish its port');
    await acknowledge(reaper.host, port, `${processLabel}=${options.process}`, signal);
  } catch (error) {
    await reaper.remove({ signal: AbortSignal.timeout(10_000) }).catch(() => {});
    throw error;
  }
}
