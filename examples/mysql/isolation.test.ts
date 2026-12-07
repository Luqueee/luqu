import { createConnection } from 'mysql2/promise';
import type { RowDataPacket } from 'mysql2/promise';
import { expect } from 'vitest';
import { vitest } from 'luqu/vitest';
import lq from './luqu.config';

const test = lq.test(vitest);

async function users(url: string, insert?: number): Promise<number> {
  const client = await createConnection({ uri: url, allowPublicKeyRetrieval: true });
  try {
    if (insert !== undefined)
      await client.query('INSERT INTO users (id, name) VALUES (?, ?)', [insert, 'Ana']);
    const [rows] = await client.query<({ n: string } & RowDataPacket)[]>(
      'SELECT count(*) AS n FROM users',
    );
    return Number(rows[0]?.n);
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
