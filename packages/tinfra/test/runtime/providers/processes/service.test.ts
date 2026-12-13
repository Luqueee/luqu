import { describe, expect, it } from 'vitest';
import { withSession } from '../../../../src/runtime/execution';
import { external } from '../../../../src/runtime/providers';
import { service } from '../../../../src/runtime/providers/processes';
import { handle, ref } from '../../../../src/runtime/resources';

const server = `
const http = require('node:http');
const server = http.createServer((req, res) => res.end(process.env.DATABASE_URL));
server.listen(0, '127.0.0.1', () => console.log('TINFRA_READY http://127.0.0.1:' + server.address().port));
`;

describe('service', () => {
  it('starts after the resource it references and receives its output', async () => {
    const api = service({
      command: [process.execPath, '-e', server],
      env: { DATABASE_URL: ref(handle<{ url: string }>('db'), 'url') },
      ready: { type: 'http', path: '/health', timeoutMs: 2000 },
    });
    const body = await withSession(
      { api, db: external({ url: 'postgres://staging/app' }) },
      async (session) => {
        const url = session.outputs.api?.url;
        if (!url) throw new Error('Missing service URL');
        return (await fetch(url)).text();
      },
    );
    expect(body).toBe('postgres://staging/app');
  });

  it('accepts a TCP probe on the announced port', async () => {
    const api = service({
      command: [process.execPath, '-e', server],
      ready: { type: 'tcp', timeoutMs: 2000 },
    });
    await withSession({ api }, async (session) => {
      expect(session.outputs.api?.url).toMatch(/^http:\/\/127\.0\.0\.1:/);
    });
  });

  it('requires the configured HTTP status', async () => {
    const api = service({
      command: [process.execPath, '-e', server],
      ready: { type: 'http', path: '/', status: 201, timeoutMs: 300 },
    });
    const error = await withSession({ api }, async () => {}).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(Error);
    if (!(error instanceof Error)) throw new Error('Expected readiness failure');
    expect(String(error.cause)).toContain('http / returned 200');
  });
});
