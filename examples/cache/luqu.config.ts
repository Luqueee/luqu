import { docker, dragonfly, redis, valkey } from '@luqu/containers';
import { luqu } from 'luqu';

// One driver serves every server of the Redis protocol; `store: true` gives each a typed `client`.
const lq = luqu
  .use(docker())
  .bind('redis', redis(), { store: true })
  .bind('valkey', valkey(), { store: true })
  .bind('dragonfly', dragonfly(), { store: true });

export default lq;
