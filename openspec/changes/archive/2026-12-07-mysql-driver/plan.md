# MySQL driver

## Scope and decisions

Add a second technology to `@tinfra/databases` to prove that the specification contract of `relational-drivers` holds beyond PostgreSQL. The maintainer asked for the driver explicitly; this proposal approves no other package, module or policy change.

- New module `@tinfra/databases/mysql` with the same files as `postgres` (`index`, `driver`, `dialect`, `catalog`, `isolation`, `errors`, `loader`), registered by hand like the first one. Exports `mysqlDriver` and `mysqlIsolation`.
- New optional peer `mysql2` of `@tinfra/databases`, pinned as a dev dependency of the workspace (`3.26.1`).
- Contract change, found by writing the driver: `RelationalDriverSpec.insert` (optional), because MySQL has no `RETURNING`. Delta spec `relational-drivers`.
- No `mysql()` container resource: it is a separate decision about images, ports and readiness; the driver is proved against a real `mysql:8.4` started by its own conformance test.

**Findings that shaped the driver** (the second technology exposed these):

- MySQL has no `CREATE DATABASE ... TEMPLATE`: `copy` re-creates each table from `SHOW CREATE TABLE` (keys, foreign keys, defaults) with `foreign_key_checks` off and copies the non-generated columns. Views, routines and triggers are not copied.
- `LIMIT ?` fails as a server-side prepared parameter with a JavaScript number on MySQL 8, so statements use `query` (values escaped by `mysql2`), not `execute`. Objects and arrays are sent as JSON text: `mysql2` would otherwise expand them into SQL fragments.
- `caching_sha2_password` needs the server public key on a connection without TLS; the driver allows retrieval only for loopback hosts (where Tinfra's containers listen), and any other host must use TLS or opt in through the URL.
- A foreign-key violation reports no column in MySQL either; `ConstraintViolation.column` stays optional and only a null violation names it (from the server message).
- `bigint` and `decimal` travel as strings, like PostgreSQL.

**Risks.** `insert` reads the row back by primary key, so a table without one cannot be inserted into through MySQL (the error says so). `DRIVER-003` and the shape rules are unchanged, which is the point: the second driver passed them with no change.

## Phase 1: MySQL driver

- [x] 1.1 Add the optional `insert` to `RelationalDriverSpec` and use it in `defineRelationalDriver`, with its tests.
- [x] 1.2 Add `src/mysql/` (files above) and register `@tinfra/databases/mysql`; add the `mysql2` peer.
- [x] 1.3 Tests: dialect and error codes, catalog mapping, loader, and a conformance test against a real `mysql:8.4` (shared suite, generated key, JSON, constraint kinds, isolation with foreign keys).
- [x] 1.4 Verify with `bun run verify:checks`, the unit tests and the consumer coverage of the new exports.
