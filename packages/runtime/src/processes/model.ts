import type { Ready } from '../providers';

/** Readiness for a service that announces or is given a loopback port. */
export type PortReady = Exclude<Ready, { type: 'exec' }>;

/** Readiness for a service that never listens, such as a background worker. */
export interface StartedReady {
  readonly type: 'started';
  /** How long the process must stay alive to count as ready; defaults to 1000 ms. */
  readonly settleMs?: number;
}

/** What a caller can watch of a service while it starts; callbacks must not throw. */
export interface ServiceObserver {
  /**
   * Each line the process prints on standard output or error. Giving it means the process's error
   * output is no longer shown on this process's own: the caller decides what to do with it.
   */
  readonly output?: (line: string) => void;
  /** The free port chosen for `{port}`, before the process starts. */
  readonly port?: (port: number) => void;
}

/** How to start a local process and when it counts as ready. */
export interface ProcessConfig {
  /** Working directory. */
  readonly cwd: string;
  /** Executable and arguments; no shell is involved. */
  readonly command: readonly string[];
  readonly env?: Readonly<Record<string, string>>;
  /** Probe after the process prints `LUQU_READY <url>` or is given `{port}`; 30 second timeout by default. */
  readonly ready: PortReady | StartedReady;
  readonly observe?: ServiceObserver;
}
