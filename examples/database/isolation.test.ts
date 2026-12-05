import { Client } from 'pg';
import { expect } from 'vitest';
import { vitest } from 'luqu/vitest';
import lq from './luqu.config';

const test = lq.test(vitest);

async function users(url: string, insert?: number): Promise<number> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    if (insert !== undefined)
      await client.query('INSERT INTO users (id, name) VALUES ($1, $2)', [insert, 'Ana']);
    const result = await client.query<{ n: string }>('SELECT count(*) AS n FROM users');
    return Number(result.rows[0]?.n);
  } finally {
    await client.end();
  }
}

// Both tests find the migrated `users` table, and neither sees the row of the other.
test('writes to its own database', { needs: ['db'] }, async ({ db }) => {
  expect(await users(db.url, 1)).toBe(1);
});

test('does not see the rows of another test', { needs: ['db'] }, async ({ db }) => {
  expect(await users(db.url)).toBe(0);
});
