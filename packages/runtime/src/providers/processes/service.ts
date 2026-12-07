import type { Ref, Resource } from '../../resources';
import type { PortReady, ProcessConfig, ServiceObserver, StartedReady } from './model';
import { processProvider, startedProvider } from './provider';

export interface ServiceOptions {
  /**
   * Executable and arguments; no shell is involved. Every `{port}` is replaced by a free loopback
   * port chosen for this run, and then the process does not need to announce one.
   */
  readonly command: readonly string[];
  /** Working directory; defaults to the current one. */
  readonly cwd?: string;
  /** Environment of the process; values may be references to other resources, and `{port}` is replaced as in `command`. */
  readonly env?: Readonly<Record<string, string | Ref>>;
  /** Probe the announced or given URL (30 seconds by default), or `started` for a process with no port. */
  readonly ready: PortReady | StartedReady;
  /** Watches the process: its output line by line and the port it was given. */
  readonly observe?: ServiceObserver;
}

/**
 * A local process that Luqu starts for the session and stops afterwards, together with the
 * processes it started (it runs in its own process group).
 *
 * Either the process picks its own port and prints `LUQU_READY http://127.0.0.1:<port>` on stdout,
 * or Luqu picks a free loopback port and puts it where `{port}` appears in `command` or `env`.
 * Luqu then runs the readiness probe and exposes the base URL as the `url` output. With
 * `ready: { type: 'started' }` the process has no port and no `url`.
 *
 * @param options - Command, working directory, environment and readiness.
 * @returns A resource with the output `url`, or none with `started`. Put references in `env` to
 * start after other resources.
 * @example
 * ```ts
 * service({
 *   command: ['go', 'run', '.'],
 *   cwd: './backend',
 *   env: { DATABASE_URL: ref(db, 'url') },
 *   ready: { type: 'http', path: '/health' },
 * });
 * service({
 *   command: ['uvicorn', 'app:app', '--port', '{port}'],
 *   ready: { type: 'http', path: '/health' },
 * });
 * ```
 */
export function service(
  options: ServiceOptions & { readonly ready: StartedReady },
): Resource<Record<string, never>, ProcessConfig>;
export function service(
  options: ServiceOptions & { readonly ready: PortReady },
): Resource<{ url: string }, ProcessConfig>;
export function service(options: ServiceOptions) {
  const config: ProcessConfig = {
    cwd: options.cwd ?? process.cwd(),
    command: options.command,
    ready: options.ready,
    ...(options.observe ? { observe: options.observe } : {}),
  };
  const provider = options.ready.type === 'started' ? startedProvider : processProvider;
  return { kind: 'process', provider, config, inputs: options.env ?? {} };
}
