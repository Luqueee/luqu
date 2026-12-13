import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';

const upstream = 'http://127.0.0.1:8080';
const service = spawn('/work/bin/external-service', { stdio: 'inherit' });
let stopping = false;
let failed = false;

// The upstream example listens on a fixed :8080; Tinfra needs an ephemeral port that announces readiness.
const server = createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    try {
      const probe = await fetch(`${upstream}/ping`, { signal: AbortSignal.timeout(1000) });
      await probe.body?.cancel();
      res.writeHead(probe.ok ? 200 : 503).end();
    } catch {
      res.writeHead(503).end();
    }
    return;
  }
  const forwarded = request(
    `${upstream}${req.url ?? '/'}`,
    { method: req.method, headers: req.headers },
    (response) => {
      res.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(res);
    },
  );
  forwarded.on('error', () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(forwarded);
});

service.on('error', (error) => {
  console.error(error);
  process.exit(1);
});
service.on('exit', (code, signal) => {
  server.close();
  process.exit(failed ? 1 : stopping ? 0 : code || (signal ? 1 : 0));
});
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopping = true;
    server.close();
    service.kill(signal);
  });
}
server.on('error', (error) => {
  console.error(error);
  failed = true;
  stopping = true;
  service.kill('SIGTERM');
});
server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address !== 'string') {
    console.log(`TINFRA_READY http://127.0.0.1:${address.port}`);
  }
});
