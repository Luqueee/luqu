import type { Ready } from '../providers';

/** Readiness for a service that announces or is given a loopback port. */
export type PortReady = Exclude<Ready, { type: 'exec' }>;

/** Readiness for a service that never listens, such as a background worker. */
export interface StartedReady {
  readonly type: 'started';
  /** How long the process must stay alive to count as ready; defaults to 1000 ms. */
  readonly settleMs?: number;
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
}
