import { createServer } from 'node:net';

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
