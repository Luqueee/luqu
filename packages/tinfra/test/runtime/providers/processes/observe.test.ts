import { describe, expect, it } from 'vitest';
import { withSession } from '../../../../src/runtime/execution';
import { service } from '../../../../src/runtime/providers/processes';

const script = `
console.log('to stdout');
console.error('to stderr');
require('node:http').createServer((_, res) => res.end('ok')).listen(Number(process.env.PORT), '127.0.0.1');
`;

describe('a service that is observed', () => {
  it('reports the port it was given and every output line of both streams', async () => {
    const lines: string[] = [];
    const ports: number[] = [];
    const api = service({
      command: [process.execPath, '-e', script],
      env: { PORT: '{port}' },
      ready: { type: 'http', path: '/', timeoutMs: 5000 },
      observe: { output: (line) => lines.push(line), port: (port) => ports.push(port) },
    });
    await withSession({ api }, async (session) => {
      expect(ports).toEqual([Number(new URL(session.outputs.api?.url ?? '').port)]);
    });
    expect(lines.toSorted()).toEqual(['to stderr', 'to stdout']);
  });

  it('sees the output of a program that dies, which is where the reason is', async () => {
    const lines: string[] = [];
    const api = service({
      command: [process.execPath, '-e', "console.error('missing DATABASE_URL'); process.exit(3)"],
      ready: { type: 'tcp', timeoutMs: 2000 },
      env: { PORT: '{port}' },
      observe: { output: (line) => lines.push(line) },
    });
    const error = await withSession({ api }, async () => {}).catch((cause: unknown) => cause);
    expect(String(error instanceof Error ? error.cause : error)).toContain('code 3');
    expect(lines).toEqual(['missing DATABASE_URL']);
  });
});
