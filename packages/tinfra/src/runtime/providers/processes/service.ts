import type { Dependency, Input, Ref, Resource } from '../../resources';
import type { JobConfig, PortReady, ProcessConfig, ServiceObserver, StartedReady } from './model';
import { jobProvider, portInput, processProvider, startedProvider } from './provider';

export interface ServiceOptions {
  /**
   * Executable and arguments; no shell is involved. Every `{port}` is replaced by a free loopback
   * port chosen for this run, and then the process does not need to announce one.
   */
  readonly command: readonly string[];
  /** Working directory; defaults to the current one. */
  readonly cwd?: string;
  /** Environment of the process; values may be references to other resources, and `{port}` is replaced as in `command`. */
  readonly env?: Readonly<Record<string, Input>>;
  /**
   * Fixed loopback port (1–65535) for HTTP/TCP readiness. It must be free before the process starts
   * and cannot be combined with `{port}`. Another process can bind it after the check. A `ref` to
   * the `port` of a {@link port} resource gives the same port to whoever else needs it first.
   */
  readonly port?: number | Ref;
  /**
   * Resources that must be ready before this one starts, besides the ones its `env` references.
   * Use it when the order matters but no value passes between them.
   */
  readonly dependsOn?: readonly Dependency[];
  /** Probe the announced or given URL (30 seconds by default), or `started` for a process with no port. */
  readonly ready: PortReady | StartedReady;
  /** Watches the process: its output line by line and the port it was given. */
  readonly observe?: ServiceObserver;
}

/**
 * A local process that Tinfra starts for the session and stops afterwards, together with the
 * processes it started (it runs in its own process group).
 *
 * Either the process prints `TINFRA_READY http://127.0.0.1:<port>`, Tinfra fills `{port}` with a
 * free port, or `port` specifies a fixed port that the process is already configured to use.
 * Tinfra probes the URL and exposes it as `url`. With `ready: { type: 'started' }` there is no port
 * or `url`. A free-port check cannot reserve the port until the process binds it.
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
): Resource<{ log: string }, ProcessConfig>;
export function service(
  options: ServiceOptions & { readonly ready: PortReady },
): Resource<{ url: string; log: string }, ProcessConfig>;
export function service(options: ServiceOptions) {
  const config: ProcessConfig = {
    cwd: options.cwd ?? process.cwd(),
    command: options.command,
    ready: options.ready,
    ...(typeof options.port === 'number' ? { port: options.port } : {}),
    ...(options.observe ? { observe: options.observe } : {}),
  };
  const provider = options.ready.type === 'started' ? startedProvider : processProvider;
  const reserved = options.port !== undefined && typeof options.port !== 'number';
  return {
    kind: 'process',
    provider,
    config,
    inputs: { ...options.env, ...(reserved ? { [portInput]: options.port } : {}) },
    ...(options.dependsOn ? { dependsOn: options.dependsOn } : {}),
  };
}

/** What {@link serviceWith} fixes for every service it creates. */
export interface ServiceDefaults {
  readonly cwd?: string;
  /** Merged under the `env` of each service; the service wins on a clash. */
  readonly env?: Readonly<Record<string, Input>>;
  readonly observe?: ServiceObserver;
  /** Added to the `dependsOn` of each service. */
  readonly dependsOn?: readonly Dependency[];
}

/**
 * A `service` with shared settings, for a project whose services have the same environment or
 * working directory.
 *
 * @param defaults - `cwd`, `env`, `observe` and `dependsOn` to apply to each service.
 * @returns A function with the signature of {@link service}.
 * @example
 * ```ts
 * const kena = serviceWith({ env: { INFISICAL_URL: ref(infisical, 'url') } });
 * kena({ command: ['./gateway'], ready: { type: 'tcp' }, port: 4000 });
 * ```
 */
export function serviceWith(defaults: ServiceDefaults) {
  function configured(
    options: ServiceOptions & { readonly ready: StartedReady },
  ): Resource<{ log: string }, ProcessConfig>;
  function configured(
    options: ServiceOptions & { readonly ready: PortReady },
  ): Resource<{ url: string; log: string }, ProcessConfig>;
  function configured(options: ServiceOptions) {
    const merged = {
      ...options,
      ...(defaults.cwd !== undefined && options.cwd === undefined ? { cwd: defaults.cwd } : {}),
      ...(defaults.observe !== undefined && options.observe === undefined
        ? { observe: defaults.observe }
        : {}),
      env: { ...defaults.env, ...options.env },
      ...(defaults.dependsOn || options.dependsOn
        ? { dependsOn: [...(defaults.dependsOn ?? []), ...(options.dependsOn ?? [])] }
        : {}),
    };
    return merged.ready.type === 'started'
      ? service({ ...merged, ready: merged.ready })
      : service({ ...merged, ready: merged.ready });
  }
  return configured;
}

export interface JobOptions {
  /** Executable and arguments; no shell is involved. */
  readonly command: readonly string[];
  /** Working directory; defaults to the current one. */
  readonly cwd?: string;
  /** Environment of the command; values may be references to other resources. */
  readonly env?: Readonly<Record<string, Input>>;
  /** Resources that must be ready before the command runs, besides the ones its `env` references. */
  readonly dependsOn?: readonly Dependency[];
  /** Watches the command's output line by line. */
  readonly observe?: ServiceObserver;
}

/**
 * A command that runs once, to completion, when the session starts it: migrations, a seed, a build.
 *
 * It is ready when the command exits 0, so what depends on it (through `ref(job, 'log')` or
 * `dependsOn`) starts afterwards. Any other end fails the session with the exit status and the end
 * of the output. The command stops with the session if it is still running.
 *
 * @param options - Command, working directory, environment and dependencies.
 * @returns A resource with the output `log`, the file with the command's output (see {@link logs}).
 * @example
 * ```ts
 * const lq = tinfra
 *   .bind('db', postgres())
 *   .bind('migrated', ({ db }) => job({ command: ['./migrate', 'up'], env: { DATABASE_URL: ref(db, 'url') } }))
 *   .bind('api', ({ migrated }) => service({ command: ['./api'], dependsOn: [migrated], ready: { type: 'tcp' }, port: 8080 }));
 * ```
 */
export function job(options: JobOptions): Resource<{ log: string }, JobConfig> {
  const config: JobConfig = {
    cwd: options.cwd ?? process.cwd(),
    command: options.command,
    ...(options.observe ? { observe: options.observe } : {}),
  };
  return {
    kind: 'job',
    provider: jobProvider,
    config,
    inputs: options.env ?? {},
    ...(options.dependsOn ? { dependsOn: options.dependsOn } : {}),
  };
}
