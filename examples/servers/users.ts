import { createServer } from 'node:http';

const users: Record<string, string> = { ada: 'Ada Lovelace' };

const server = createServer((req, res) => {
  if (req.url === '/health') {
    res.end('ok');
    return;
  }
  const id = req.url?.split('/')[2] ?? '';
  const name = users[id];
  res.setHeader('content-type', 'application/json');
  res.statusCode = name === undefined ? 404 : 200;
  res.end(JSON.stringify(name === undefined ? { message: 'User not found' } : { id, name }));
});

server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  if (address !== null && typeof address === 'object')
    console.log(`TINFRA_READY http://127.0.0.1:${address.port}`);
});
