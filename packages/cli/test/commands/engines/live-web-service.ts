export const service = String.raw`import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
const [port, marker, requests, mode] = process.argv.slice(2);
const server = createServer((request, response) => {
  appendFileSync(requests, (request.url ?? '') + '\n');
  if (mode === 'fail') {
    response.writeHead(503);
    response.end('not ready');
    return;
  }
  if (mode === 'pending-image' && request.url === '/pending-image') return;
  if (mode === 'pending-image') {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<button>Available now</button><img src="/pending-image">');
    return;
  }
  if (mode === 'slow' && request.url === '/slow') return;
  response.writeHead(200, { 'content-type': 'text/html' });
  response.end('<!doctype html><button aria-label="Public control">go</button><span id="computed">Computed action</span><button aria-labelledby="computed">wrong name</button><button aria-label="' + process.env.LUQU_PRIVATE + '">private</button><input type="password" aria-label="PRIVATE_AX_LABEL" value="PRIVATE_VALUE"><a href="/slow">slow</a><a href="/SECRET-live-value">private route</a>');
});
server.on('error', (error) => {
  appendFileSync(marker, 'error:' + error.code + '\n');
  process.exitCode = 1;
});
appendFileSync(marker, 'attempt\n');
if (process.argv[6] === process.env.LUQU_PRIVATE) appendFileSync(marker, 'argument-preserved\n');
server.listen(Number(port), '127.0.0.1', () => appendFileSync(marker, 'listening\n'));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  if (server.listening) server.close();
});
`;
