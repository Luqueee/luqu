# Reuse one connection per logical database

Every `client.database(n)` opened a new connection. Measured against Redis 7 (`INFO clients`): 1 connection for the client, 21 after 20 calls to `database(1)` (22 with the observer); all were closed when the client was disposed, so nothing leaked, but a loop or a helper that calls `database(n)` per operation held one connection per call until the end of the session. The client now keeps one derived client per database number while it is open: after 20 calls the same measure shows 2 connections for the client and database 1.

A derived client that the caller disposes leaves the table, so the next `database(n)` opens a fresh connection instead of returning a closed client. Two callers holding the same number share one client, so disposing it ends it for both; this is the cost of sharing, documented on `database`. The return type and everything else are unchanged.

## Phase 1 — Share the connection

- [x] `database(n)` returns the open client of that number, concurrent calls included; a failed open is not kept.
- [x] Disposing the client closes every derived client once; disposing a derived client removes it from its parent.
- [x] Test with the memory driver (connection and close counts), documented on `database` and in the storage guide, API report regenerated.
