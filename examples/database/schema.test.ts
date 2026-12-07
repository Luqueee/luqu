import { expect, it } from 'vitest';
import { schema } from './schema';

// `luqu introspect db` writes the schema it reads from the real database; `bun run example:<name>`
// runs it before the tests, so this fails when schema.ts has drifted from the migration.
it('schema.ts is what luqu introspect reads', async () => {
  const generated: unknown = await import(new URL('./.luqu/db/schema.ts', import.meta.url).href);
  expect(Reflect.get(Object(generated), 'schema')).toEqual(schema);
});
