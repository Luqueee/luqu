import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFileRegistry, fromBinary } from '@bufbuild/protobuf';
import { FileDescriptorSetSchema } from '@bufbuild/protobuf/wkt';
import { grpcJs } from '@luqu/clients';
import { http } from '@luqu/http';
import { service } from '@luqu/runtime';
import { Effect } from 'effect';
import { luqu } from 'luqu';

const registry = createFileRegistry(
  fromBinary(FileDescriptorSetSchema, readFileSync('complete.pb')),
);
const method = registry.getService('fixture.Tree')?.methods.find((item) => item.name === 'Get');
assert.equal(method?.methodKind, 'unary');
const httpServer = `
  const http = require('node:http');
  http.createServer((request, response) => {
    response.writeHead(request.url === '/health' ? 200 : 404, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ service: 'node-http', healthy: request.url === '/health' }));
  }).listen(Number(process.env.PORT), '127.0.0.1', () => console.log('PID ' + process.pid));
`;

/** @param {number[]} pids */
function observer(pids) {
  return {
    /** @param {string} line */
    output: (line) => {
      const match = /^PID (\d+)$/.exec(line);
      if (match) pids.push(Number(match[1]));
    },
  };
}

/** @param {number[]} pids */
function assertStopped(pids) {
  assert.equal(pids.length, 2);
  for (const pid of pids) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
}

async function run(fail) {
  /** @type {number[]} */
  const pids = [];
  const project = luqu
    .bind(
      'grpc',
      service({
        command: [process.execPath, 'multiprotocol-server.mjs'],
        env: { PORT: '{port}' },
        ready: { type: 'tcp', timeoutMs: 5000 },
        observe: observer(pids),
      }),
      { client: async ({ url }) => grpcJs({ baseUrl: url, security: { kind: 'insecure' } }) },
    )
    .bind(
      'http',
      service({
        command: [process.execPath, '-e', httpServer],
        env: { PORT: '{port}' },
        ready: { type: 'http', path: '/health', timeoutMs: 5000 },
        observe: observer(pids),
      }),
    );
  /** @type {import('@luqu/clients').UnaryMethod<Record<string, unknown>, import('@bufbuild/protobuf').Message & { value: bigint }> | undefined} */
  let check;
  const test = Effect.gen(function* () {
    const env = yield* Effect.acquireRelease(
      Effect.promise(() => project.start(['grpc', 'http'])),
      (value) => Effect.promise(() => value[Symbol.asyncDispose]()),
    );
    check = env.grpc.client.bind(method);
    const result = yield* Effect.promise(() => check.result({ value: 41n }, { timeoutMs: 5000 }));
    assert.equal(result.status.code, 0);
    assert.equal(result.data?.value, 42n);
    const response = yield* Effect.promise(() =>
      http.client({ baseUrl: env.http.url }).get('/health'),
    );
    assert.equal(response.status, 200);
    assert.deepEqual(yield* Effect.promise(() => response.json()), {
      service: 'node-http',
      healthy: true,
    });
    if (fail) yield* Effect.fail(new Error('intentional failure'));
  });
  if (fail) await assert.rejects(Effect.runPromise(Effect.scoped(test)), /intentional failure/);
  else await Effect.runPromise(Effect.scoped(test));
  assertStopped(pids);
  assert.ok(check);
  await assert.rejects(() => check.result({ value: 1n }), /disposed/);
}

await run(false);
await run(true);
