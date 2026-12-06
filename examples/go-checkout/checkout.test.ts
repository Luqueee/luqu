import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pool } from 'pg';
import lq, { lostReply } from '#project';

type Invoice = { invoiceId: number; key: string; totalCents: number };
type Order = Invoice & { orderId: number };

// Each test gets a fresh database, so extra rows here would reveal duplicate writes.
async function persisted(sql: Pool) {
  const invoices = await sql.query<Invoice>(
    'SELECT id AS "invoiceId", idempotency_key AS key, total_cents AS "totalCents" FROM invoices',
  );
  const orders = await sql.query<Order>(
    'SELECT id AS "orderId", invoice_id AS "invoiceId", idempotency_key AS key, total_cents AS "totalCents" FROM orders',
  );
  return { invoices: invoices.rows, orders: orders.rows };
}

await test('creates an order linked to its invoice', async () => {
  // Luqu starts Checkout's dependencies and releases them when the test ends.
  await using env = await lq.start(['checkout', 'sql']);
  const purchase = { key: 'happy-checkout', totalCents: 2500 };
  const result = await env.checkout.client.result('createOrder', {
    headers: { 'idempotency-key': purchase.key },
    body: { totalCents: purchase.totalCents },
  });
  assert.equal(result.status, 201);
  // Verify that the IDs returned by Checkout match the rows in PostgreSQL.
  assert.deepEqual(await persisted(env.sql), {
    invoices: [{ invoiceId: result.data.invoiceId, ...purchase }],
    orders: [{ ...result.data, ...purchase }],
  });
});

await test('retries checkout after billing commits but its reply is lost', async () => {
  // This variant drops the first Billing response after Billing saves the invoice.
  await using env = await lostReply.start(['checkout', 'sql']);
  const purchase = { key: 'lost-reply-checkout', totalCents: 4200 };
  const input = {
    headers: { 'idempotency-key': purchase.key },
    body: { totalCents: purchase.totalCents },
  };
  const first = await env.checkout.client.result('createOrder', input);
  assert.equal(first.status, 502);
  assert.deepEqual(first.data, { error: 'billing unavailable' });

  // A 502 does not mean Billing rolled back: the invoice exists, but the order does not.
  const before = await persisted(env.sql);
  const [invoice] = before.invoices;
  assert.ok(invoice);
  assert.deepEqual(before, {
    invoices: [{ invoiceId: invoice.invoiceId, ...purchase }],
    orders: [],
  });

  // Retrying with the same key must reuse the invoice that Billing already saved.
  const retried = await env.checkout.client.result('createOrder', input);
  assert.equal(retried.status, 201);
  assert.equal(retried.data.invoiceId, invoice.invoiceId);

  const repeat = await env.checkout.client.result('createOrder', input);
  assert.equal(repeat.status, 201);
  assert.deepEqual(repeat.data, retried.data);
  // The same key cannot be reused for a different amount.
  const conflict = await env.checkout.client.result('createOrder', {
    ...input,
    body: { totalCents: purchase.totalCents + 1 },
  });
  assert.equal(conflict.status, 409);

  assert.deepEqual(await persisted(env.sql), {
    invoices: [invoice],
    orders: [{ ...retried.data, ...purchase }],
  });
});
