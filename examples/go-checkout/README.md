# Go checkout with PostgreSQL

Checkout calls Billing to create an invoice before it records the order. Both are real Go HTTP services using the PostgreSQL 17 container owned by the Luqu session. This example creates invoices in a test database; it never charges a payment provider.

From the Luqu repository root, with Bun 1.3.14, Node 24, Go 1.25 or newer, and a local Docker daemon:

```sh
bun install --frozen-lockfile
bun run example:go-checkout
```

`checkout.test.ts` runs two cases, each in its own Luqu session:

1. **Normal checkout.** Send a typed `POST /orders`. Check that the returned order and invoice IDs describe the rows actually stored in PostgreSQL.
2. **Lost billing response.** `luqu.with()` points Checkout at a proxy without replacing Billing or PostgreSQL. Billing commits the invoice and the proxy closes the first HTTP connection before Checkout receives a response. After Checkout returns `502`, assert that one invoice exists but no order does. Retry with the same idempotency key and verify that the original invoice is reused, one order is created, and a further retry changes neither ID nor row count.

Each test selects its project directly. Luqu closes the SQL pool, the Go processes, and PostgreSQL on exit from `await using`, even if an assertion fails.
