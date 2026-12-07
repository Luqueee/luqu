import { fileURLToPath } from 'node:url';
import { docker, postgres } from '@luqu/containers';
import { luqu } from 'luqu';
import { schema } from './schema';

const lq = luqu
  .use(docker())
  // `migrate` is your migration command: `luqu introspect db` runs it on the fresh database
  // (with DATABASE_URL) before it reads the catalog.
  .bind(
    'db',
    postgres({
      migrate: [process.execPath, fileURLToPath(new URL('./migrate.ts', import.meta.url))],
    }),
    // Every test gets its own copy of the migrated database, removed when the test ends; the copy of a failed test is kept.
    { schema, isolate: 'test', keep: 'on-failure' },
  );

export default lq;
