import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const consumer = createRequire(import.meta.url);
const luquEntry = import.meta.resolve('luqu');
const luqu = createRequire(luquEntry);
const sdks = [
  '@apidevtools/swagger-parser',
  '@balena/dockerignore',
  '@bufbuild/protoc-gen-es/package.json',
  '@openclaw/fs-safe',
  '@puppeteer/browsers',
  'dockerode',
  'ioredis',
  'json-schema-to-typescript',
  'mysql2',
  'pg',
  'playwright-core',
  'puppeteer-core',
  'testcontainers',
  'typescript',
  'vite',
  'yaml',
];
for (const sdk of sdks)
  assert.ok(import.meta.resolve(sdk, luquEntry), `Luqu cannot resolve ${sdk}`);
for (const name of [
  '@luqu/cli',
  '@luqu/kit',
  'vitest',
  '@luqu/discovery-go-linux-x64',
  '@luqu/discovery-go-darwin-arm64',
]) {
  assert.throws(
    () => import.meta.resolve(name, luquEntry),
    { code: 'ERR_MODULE_NOT_FOUND' },
    `${name} unexpectedly installed`,
  );
}
await import('luqu');
if (process.argv.includes('--conflicting-tooling')) {
  assert.equal(consumer('vite/package.json').version, '7.3.1');
  assert.equal(consumer('typescript/package.json').version, '5.9.3');
  assert.equal(luqu('vite/package.json').version, '8.4.1');
  assert.equal(luqu('typescript/package.json').version, '6.0.3');
}
console.log(
  `Resolved ${sdks.length} Luqu SDKs${process.argv.includes('--conflicting-tooling') ? ' with conflicting project tooling' : ''}`,
);
