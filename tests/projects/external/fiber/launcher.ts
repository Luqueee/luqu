import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';

const service = spawn('/work/bin/external-service', { stdio: 'inherit' });
let stopping = false;
let failed = false;

// La receta solo expone POST en :3000; la salud consulta el servicio real.
const server = createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    try {
      const probe = await fetch('http://127.0.0.1:3000/struct', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'probe', email: 'probe@example.com', age: 1 }),
        signal: AbortSignal.timeout(1000),
      });
      await probe.body?.cancel();
      res.writeHead(probe.ok ? 200 : 503).end();
    } catch {
      res.writeHead(503).end();
    }
    return;
  }
  if (req.method !== 'POST' || req.url !== '/struct') {
    res.writeHead(404).end();
    return;
  }
  const upstream = request(
    'http://127.0.0.1:3000/struct',
    {
      method: 'POST',
      headers: req.headers,
    },
    (response) => {
      res.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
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
