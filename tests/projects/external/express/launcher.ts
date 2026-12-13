import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.env.PORT = '8081';
createRequire(import.meta.url)(fileURLToPath(new URL('./repo/index.js', import.meta.url)));
console.log('TINFRA_READY http://127.0.0.1:8081');
