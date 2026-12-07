# mysql

The same two steps as [database](../database), on MySQL 8: a typed schema read from a real server, and one private copy of the migrated database per test.

**1. Introspect.** `luqu introspect db` starts the MySQL of `luqu.config.ts`, runs the migration command declared for it, reads the catalog and writes `.luqu/db/schema.ts`.

```
bun run example:mysql
```

`mysql()` needs no driver in your config: it carries the one of `@luqu/databases`. Needs Docker and the `mysql2` package in the project.

**2. Isolate each test.** `isolate: 'test'` gives every test its own copy of the migrated database, so `isolation.test.ts` writes a row in one test and finds none in the next. MySQL has no native template copy: Luqu re-creates each table of the migrated template (keys, foreign keys and defaults included) and copies its rows. Views, routines and triggers are not copied.

Things that differ from PostgreSQL:

- The account is `root`: it is the one that may create databases, which isolation needs.
- Without TLS, MySQL 8 may ask for the server public key to authenticate. Luqu's own connection allows it on loopback, where its containers listen; your own client (`migrate.ts`, the test) needs `allowPublicKeyRetrieval: true` for the same reason.
- `bigint` and `decimal` columns arrive as strings; JSON objects and arrays you insert through `db.client.insert` are sent as JSON.
- An insert has no `RETURNING`: Luqu reads the row back by primary key, so a table without one cannot be inserted into.
