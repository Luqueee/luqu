import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createSecureServer } from 'node:http2';
import { createFileRegistry, fromBinary } from '@bufbuild/protobuf';
import { FileDescriptorSetSchema } from '@bufbuild/protobuf/wkt';
import { grpcJs } from '@luqu/clients';

const registry = createFileRegistry(
  fromBinary(FileDescriptorSetSchema, await readFile('./clients-tls/complete.pb')),
);
const method = registry.getService('fixture.Tree').methods.find((item) => item.name === 'Get');
const key = await readFile('./clients-tls/localhost-key.pem');

/** @param {{ fixture: string, target: string, valid: boolean, cert: Buffer, getAuthority: () => string | undefined, mutual: boolean }} options */
async function checkCase({ fixture, target, valid, cert, getAuthority, mutual }) {
  const client = grpcJs({
    baseUrl: `https://${target}`,
    security: { kind: 'tls', ca: cert, ...(mutual ? { cert, key } : {}) },
  });
  const untrusted = grpcJs({ baseUrl: `https://${target}`, security: { kind: 'tls' } });
  try {
    const result = await client.bind(method).result({ value: 7n }, { timeoutMs: 2000 });
    assert.equal(result.status.code === 0, valid, `${fixture} ${target}: ${result.status.message}`);
    if (valid) assert.equal(getAuthority(), target);
    assert.notEqual((await untrusted.bind(method).result({}, { timeoutMs: 2000 })).status.code, 0);
    if (mutual) await checkNoClientCert(target, cert);
  } finally {
    await client[Symbol.asyncDispose]();
    await untrusted[Symbol.asyncDispose]();
  }
}
/** @param {string} target @param {Buffer} cert */
async function checkNoClientCert(target, cert) {
  const client = grpcJs({ baseUrl: `https://${target}`, security: { kind: 'tls', ca: cert } });
  try {
    assert.notEqual((await client.bind(method).result({}, { timeoutMs: 2000 })).status.code, 0);
  } finally {
    await client[Symbol.asyncDispose]();
  }
}

/** @param {string} fixture @param {Array<[string, boolean]>} expectations @param {boolean} mutual */
async function checkFixture(fixture, expectations, mutual = false) {
  const cert = await readFile(`./clients-tls/${fixture}`);
  const server = createSecureServer({
    key,
    cert,
    ...(mutual ? { ca: cert, requestCert: true, rejectUnauthorized: true } : {}),
  });
  server.on('tlsClientError', () => {});
  /** @type {string | undefined} */
  let authority;
  server.on('stream', (stream, headers) => {
    authority = headers[':authority'];
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => {
      stream.respond(
        { ':status': 200, 'content-type': 'application/grpc' },
        { waitForTrailers: true },
      );
      stream.on('wantTrailers', () => stream.sendTrailers({ 'grpc-status': '0' }));
      stream.end(Buffer.concat(chunks));
    });
    stream.on('error', () => {});
  });
  const listening = once(server, 'listening');
  server.listen(0, '::');
  await listening;
  try {
    for (const [host, valid] of expectations)
      await checkCase({
        fixture,
        target: `${host}:${server.address().port}`,
        valid,
        cert,
        getAuthority: () => authority,
        mutual,
      });
  } finally {
    const closed = once(server, 'close');
    server.close();
    await closed;
  }
}

for (const [fixture, expectations] of [
  [
    'dual-ip-cert.pem',
    [
      ['127.0.0.1', true],
      ['[::1]', true],
      ['localhost', true],
    ],
  ],
  [
    'wrong-ip-cert.pem',
    [
      ['127.0.0.1', false],
      ['[::1]', false],
      ['localhost', false],
    ],
  ],
  [
    'dns-only-cert.pem',
    [
      ['127.0.0.1', false],
      ['[::1]', false],
      ['localhost', true],
    ],
  ],
])
  await checkFixture(fixture, expectations);
await checkFixture(
  'dual-ip-cert.pem',
  [
    ['127.0.0.1', true],
    ['[::1]', true],
  ],
  true,
);
