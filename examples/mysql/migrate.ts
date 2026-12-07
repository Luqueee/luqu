// Stands for your migration tool (Prisma, Drizzle, a SQL runner): it receives the database in DATABASE_URL.
import { createConnection } from 'mysql2/promise';

// The server is a container on 127.0.0.1: MySQL 8 may need its public key to authenticate without TLS.
const client = await createConnection({
  uri: process.env['DATABASE_URL'] ?? '',
  allowPublicKeyRetrieval: true,
});
await client.query(`
  CREATE TABLE IF NOT EXISTS users (
    id int PRIMARY KEY,
    name varchar(100) NOT NULL,
    bio text,
    created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`);
await client.query(`
  CREATE TABLE IF NOT EXISTS memberships (
    user_id int NOT NULL,
    team varchar(50) NOT NULL,
    active boolean NOT NULL DEFAULT true,
    PRIMARY KEY (user_id, team),
    FOREIGN KEY (user_id) REFERENCES users (id)
  )
`);
await client.end();
