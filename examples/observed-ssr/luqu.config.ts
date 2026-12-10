import { fileURLToPath } from 'node:url';
import { luqu, service } from 'luqu';
import { playwright, webClient } from '@luqu/web';

const lq = luqu.bind(
  'site',
  service({
    command: ['npm', 'run', 'dev'],
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    port: 3198,
    ready: { type: 'http', path: '/', timeoutMs: 60_000 },
  }),
  {
    source: { kind: 'web', driver: 'playwright' },
    clientScope: 'test',
    client: webClient({ driver: playwright(), model: 'site', root: new URL('.', import.meta.url) }),
  },
);

export default lq;
