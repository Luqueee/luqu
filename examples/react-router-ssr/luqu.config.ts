import { luqu, service } from 'luqu';
import { playwright, webClient } from '@luqu/web';

const lq = luqu.bind(
  'routerSite',
  service({
    command: ['npm', 'run', 'dev'],
    port: 3101,
    ready: { type: 'http', path: '/', timeoutMs: 60_000 },
  }),
  {
    source: { kind: 'web', path: 'web-contract.json' },
    clientScope: 'test',
    client: webClient({
      driver: playwright(),
      model: 'routerSite',
      root: new URL('.', import.meta.url),
    }),
  },
);

export default lq;
