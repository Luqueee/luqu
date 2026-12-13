import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const socket = 'unix:///var/run/docker.sock';
const dockerConfig = mkdtempSync(join(tmpdir(), 'tinfra-docker-config-'));
process.once('exit', () => rmSync(dockerConfig, { recursive: true, force: true }));

function diagnostic(stderr: string): string {
  return stderr
    .replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '')
    .replace(/https?:\/\/\S+/g, '[url]')
    .replace(/(?:\/[^\s/:]+){2,}/g, '[path]')
    .replace(/\b[A-Za-z0-9_=-]{32,}\b/g, '[redacted]')
    .trim()
    .slice(-1200);
}

/** A failed attempt; `finished` is true only with proof that the command ended inside the container. */
export class DockerError extends Error {
  constructor(
    message: string,
    readonly finished: boolean,
  ) {
    super(message);
  }
}

/**
 * Runs `action` up to `attempts` times with a growing pause between tries; rethrows the last error.
 * An error for which `retryable` is false is rethrown immediately.
 */
export function retry<T>(
  attempts: number,
  action: () => T,
  pause = 2_000,
  retryable: (error: unknown) => boolean = () => true,
): T {
  let failure: unknown;
  let attempt = 0;
  do {
    sleep(pause * attempt);
    try {
      return action();
    } catch (error) {
      failure = error;
    }
  } while (++attempt < attempts && retryable(failure));
  throw failure;
}

function sleep(milliseconds: number): void {
  if (milliseconds > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

export function docker(args: readonly string[], timeout = 120_000): string {
  const result = spawnSync('docker', ['--host', socket, ...args], {
    encoding: 'utf8',
    timeout,
    maxBuffer: 12 * 1024 * 1024,
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', HOME: '/tmp', DOCKER_CONFIG: dockerConfig },
  });
  if (result.error || result.status !== 0) {
    const note = diagnostic(result.stderr ?? '');
    throw new Error(
      `Docker command failed (${result.error?.name ?? result.status ?? 'signal'})${note ? `: ${note}` : ''}`,
    );
  }
  return result.stdout;
}

export function execute(
  id: string,
  cwd: string,
  command: readonly string[],
  timeout?: number,
): string {
  return docker(
    [
      'exec',
      '--workdir',
      cwd,
      id,
      'env',
      '-i',
      'PATH=/work/go/bin:/usr/local/bin:/usr/bin:/bin',
      'HOME=/tmp',
      'CI=1',
      'GIT_CONFIG_NOSYSTEM=1',
      'GIT_CONFIG_GLOBAL=/dev/null',
      'GIT_TERMINAL_PROMPT=0',
      'GOTOOLCHAIN=local',
      'GOENV=off',
      'GOWORK=off',
      'GOVCS=*:off',
      'GOPROXY=file:///work/go-proxy',
      'GOSUMDB=off',
      'GONOSUMDB=*',
      'GOPATH=/tmp/go',
      'GOCACHE=/tmp/go-build',
      'GOFLAGS=-mod=readonly',
      'CGO_ENABLED=0',
      ...command,
    ],
    timeout,
  );
}

/** True only if the status file holds a complete exit code; a failed read or an empty file (created before the write) is no proof. */
function ended(id: string, marker: string): boolean {
  try {
    return /^\d{1,3}\n$/.test(docker(['exec', id, 'cat', marker], 15_000));
  } catch {
    return false;
  }
}

/**
 * Like `execute`, for commands that reach the network, but a single attempt. The command runs
 * under a wrapper that records its exit status in a unique file; the client's own exit code or
 * error cannot prove the command ended (a timeout or a transport error can leave the process
 * running), but a recorded status shows it did. The error is a `DockerError` whose `finished`
 * says whether that proof exists; only then may the caller retry, on a new container.
 */
export function executeNetwork(
  id: string,
  cwd: string,
  command: readonly string[],
  timeout?: number,
): string {
  const wrapper = '"$@"; status=$?; echo $status > "$0"; exit $status';
  const marker = `/tmp/.tinfra-exec-${randomUUID()}`;
  try {
    return execute(id, cwd, ['sh', '-c', wrapper, marker, ...command], timeout);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Docker command failed';
    throw new DockerError(message, ended(id, marker));
  }
}

// A busy Docker daemon can take longer than a few seconds to remove a finished container.
export function removeContainer(container: string): boolean {
  try {
    retry(3, () => docker(['rm', '-f', container], 60_000));
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates a container and runs `prepare` on it, up to three times. Only a network command that
 * provably ended (`DockerError.finished`) is retried; any other failure, a timeout included, is
 * propagated at once. Before retrying, the failed container is removed (`rm -f` kills every
 * process in it and discards its files, locks and partial downloads), so each attempt starts from
 * a new container and repeats all of `prepare`; attempts never overlap. If that removal fails the
 * error is propagated and the container stays tracked for the caller's final cleanup. `track`
 * receives the live container ('' once removed); `failed` receives each error that is actually retried (not the last one).
 */
export function prepareContainer({
  create,
  prepare,
  track,
  failed = () => {},
  pause,
}: {
  create: () => string;
  prepare: (container: string) => void;
  track: (container: string) => void;
  failed?: (error: DockerError) => void;
  pause?: number;
}): string {
  const attempts = 3;
  let attempt = 0;
  return retry(
    attempts,
    () => {
      attempt++;
      const container = create();
      track(container);
      try {
        prepare(container);
        return container;
      } catch (error) {
        // The last attempt is not retried: its container stays tracked for the final cleanup.
        if (!(error instanceof DockerError && error.finished) || attempt === attempts) throw error;
        if (!removeContainer(container)) {
          throw new Error('Container cleanup failed', { cause: error });
        }
        track('');
        failed(error);
        throw error;
      }
    },
    pause,
    (error) => error instanceof DockerError && error.finished,
  );
}
function stageBun(temporary: string): void {
  const source = docker([
    'create',
    '--network',
    'none',
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '--pids-limit',
    '32',
    '--memory',
    '128m',
    'oven/bun:1.4.2',
  ]).trim();
  try {
    docker(['cp', '-L', `${source}:/usr/local/bin/bun`, join(temporary, 'bun')]);
  } finally {
    docker(['rm', '-f', source], 15_000);
  }
}

/** Crea el contenedor aislado y prepara la versión fijada de Bun. */
export function createContainer(temporary: string): string {
  stageBun(temporary);
  const { uid, gid } = statSync(join(temporary, 'stage'));
  return docker([
    'create',
    '--network',
    'bridge',
    '--user',
    `${uid}:${gid}`,
    '--cap-drop',
    'ALL',
    '--security-opt',
    'no-new-privileges',
    '--pids-limit',
    '256',
    '--memory',
    '2g',
    '--cpus',
    '2',
    'node:24.21.0-bookworm',
    'sleep',
    '3600',
  ]).trim();
}

export function artifact(container: string, id: string, file: string): Buffer {
  const script = `const fs=require('fs');const p=process.argv[1].split('/');let s='';for(const x of p){if(!x)continue;s+='/'+x;const st=fs.lstatSync(s);if(st.isSymbolicLink())throw Error('symlink');}const st=fs.lstatSync(s);if(!st.isFile()||st.size>8388608)throw Error('invalid artifact');process.stdout.write(fs.readFileSync(s).toString('base64'));`;
  return Buffer.from(
    execute(container, '/work/case', ['bun', '-e', script, `/work/case/.tinfra/${id}/${file}`]),
    'base64',
  );
}
