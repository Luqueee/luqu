const http = require('node:http');

const greeting = process.env.GREETING;
if (!greeting) {
  console.error('GREETING is required');
  process.exit(1);
}

http
  .createServer((_, res) => res.end(greeting))
  .listen(Number(process.env.PORT ?? 3000), '127.0.0.1');
