# Go checkout with PostgreSQL

Checkout calls Billing to create an invoice before it records the order. Both are real Go HTTP services using the PostgreSQL 17 container owned by the Luqu session. This example creates invoices in a test database; it never charges a payment provider.

From the Luqu repository root, with Bun 1.3.14, Node 24, Go 1.25 or newer, and a local Docker daemon:

```sh
bun install --frozen-lockfile
bun run example:go-checkout
```

The command runs two scenarios, each with its own PostgreSQL container:

1. **Normal checkout.** `checkout.test.ts` runs through `luqu test`. The two tests send the same idempotency key with different totals. Both succeed because `isolate: 'test'` gives each test its own database and its own copies of Billing and Checkout. `testing({ inferNeeds: true })` means the unused fault proxy never starts.
2. **Lost billing response.** `retry.test.ts` runs with plain `node --test`. `luqu.with()` sends Checkout through a proxy that drops the first response after Billing saves the invoice. The test requests Checkout with `use('checkout')`, then requests Checkout and SQL together with `use(['checkout', 'sql'])`. It verifies that a retry reuses the invoice instead of creating a duplicate.

Luqu closes each SQL pool and stops the Go processes before dropping the test database. It removes the PostgreSQL containers when the two runs finish.
