import { createServer } from 'node:net';
import { Effect } from 'effect';

const placeholder = '{port}';

/** Whether any string holds the `{port}` placeholder. */
export function wantsPort(values: Iterable<string>): boolean {
  for (const value of values) if (value.includes(placeholder)) return true;
  return false;
}

/** Replaces every `{port}` in `value`. */
export function fillPort(value: string, port: number): string {
  return value.replaceAll(placeholder, String(port));
}

/** A loopback port that is free now; another process can still take it before the caller binds it. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => (port > 0 ? resolve(port) : reject(new Error('No free loopback port'))));
    });
  });
}

/** Checks a fixed port before spawning; the socket is released before the child can bind it. */
export function checkPort(port: number) {
  return Effect.callback<void, unknown>((resume) => {
    const server = createServer();
    server.once('error', (error) => resume(Effect.fail(error)));
    server.listen(port, '127.0.0.1', () => {
      server.close((error) => resume(error ? Effect.fail(error) : Effect.void));
    });
    // Wait for the pending listen callback to close the socket even when interrupted.
    return Effect.callback<void>((done) => {
      server.once('close', () => done(Effect.void));
      server.once('error', () => done(Effect.void));
    });
  });
}
