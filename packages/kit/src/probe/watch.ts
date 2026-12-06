import { connect } from 'node:net';

interface Seen {
  readonly port: number;
  v4: boolean;
  v6: boolean;
}

/** Watches which loopback address a service's port opens on. */
export interface Watcher {
  watch(name: string, port: number): void;
  /** The port, when it opened on `::1` but never on `127.0.0.1`. */
  onlyIpv6(name: string): number | undefined;
  stop(): void;
}

function opens(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port, timeout: 300 });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => resolve(false));
  });
}

/**
 * Polls the ports services were given on both loopback addresses. `localhost` can resolve to
 * `::1`, so a program that binds there looks dead to a probe of `127.0.0.1`; seeing it from the
 * outside is how the report can say so.
 */
export function createWatcher(intervalMs = 150): Watcher {
  const seen = new Map<string, Seen>();
  let timer: ReturnType<typeof setInterval> | undefined;
  const poll = () => {
    for (const item of seen.values()) {
      void opens('127.0.0.1', item.port).then((open) => (item.v4 ||= open));
      void opens('::1', item.port).then((open) => (item.v6 ||= open));
    }
  };
  return {
    watch(name, port) {
      seen.set(name, { port, v4: false, v6: false });
      timer ??= setInterval(poll, intervalMs);
    },
    onlyIpv6(name) {
      const item = seen.get(name);
      return item?.v6 && !item.v4 ? item.port : undefined;
    },
    stop() {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    },
  };
}
