import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

createRequire(import.meta.url)(
  fileURLToPath(new URL('./repo/benchmarks/fastify.cjs', import.meta.url)),
);
console.log('TINFRA_READY http://127.0.0.1:3000');
