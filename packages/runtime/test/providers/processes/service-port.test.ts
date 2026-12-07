import { describe, expect, it } from 'vitest';
import { withSession } from '../../../src/execution';
import { service } from '../../../src/providers/processes';

const listen = (port: string) => `
const http = require('node:http');
const port = Number(${port});
http.createServer((req, res) => res.end('port:' + port)).listen(port, '127.0.0.1');
`;

const make = () =>
  service({
    command: [process.execPath, '-e', listen('process.env.PORT')],
    env: { PORT: '{port}' },
    ready: { type: 'tcp', timeoutMs: 3000 },
  });

const worker = (script: string, settleMs: number) =>
  service({ command: [process.execPath, '-e', script], ready: { type: 'started', settleMs } });

describe('a service given a port', () => {
  it('receives it as an argument and needs no announcement', async () => {
    const api = service({
      command: [process.execPath, '-e', listen('process.argv[1]'), '{port}'],
      ready: { type: 'http', path: '/', timeoutMs: 3000 },
    });
    await withSession({ api }, async (session) => {
      const url = session.outputs.api?.url ?? '';
      expect(await (await fetch(url)).text()).toBe(`port:${new URL(url).port}`);
    });
  });

  it('receives it in the environment, and two services get different ports', async () => {
    await withSession({ a: make(), b: make() }, async (session) => {
      const urls = [session.outputs.a?.url, session.outputs.b?.url];
      expect(new Set(urls).size).toBe(2);
      for (const url of urls) expect(await (await fetch(url ?? '')).text()).toMatch(/^port:\d+$/);
    });
  });
});

describe('a service with no port', () => {
  it('is ready once it has stayed alive, and has no url', async () => {
    await withSession({ worker: worker('setInterval(() => {}, 1000)', 100) }, async (session) => {
      expect(session.outputs.worker).toEqual({});
    });
  });

  it('fails with its exit status when it exits first', async () => {
    const error = await withSession(
      { worker: worker('process.exit(3)', 3000) },
      async () => {},
    ).catch((cause: unknown) => cause);
    expect(String(error instanceof Error ? error.cause : error)).toContain('code 3');
  });
});
