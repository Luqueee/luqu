import { docker, dragonfly, redis, valkey } from '@luqu/containers';
import { luqu } from 'luqu';

// One driver serves every server of the Redis protocol; `store: true` gives each a typed `client`.
// `fresh: 'test'` starts a new server for every test and removes it when the test ends, so the
// data of a test (and of a service that used the server) never reaches another.
const lq = luqu
  .use(docker())
  .bind('redis', redis(), { store: true, fresh: 'test' })
  .bind('valkey', valkey(), { store: true, fresh: 'test' })
  .bind('dragonfly', dragonfly(), { store: true, fresh: 'test' });

export default lq;
