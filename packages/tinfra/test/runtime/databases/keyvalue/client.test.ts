import { expect, it } from 'vitest';
import { defineKeyValueDriver, keyValueClient } from '../../../../src/runtime';
import type { KeyValueDriverSpec } from '../../../../src/runtime';
import { memoryKeyValueDriver } from './memory-driver';

it('reads, writes, counts and deletes through any driver', async () => {
  const { driver } = memoryKeyValueDriver();
  await using client = await keyValueClient(driver, {});
  await client.set('session:1', 'a');
  await client.set('session:2', 'b', { ttlSeconds: 60 });
  await client.set('other', 'c');
  expect(await client.get('session:1')).toBe('a');
  expect(await client.get('nothing')).toBeUndefined();
  expect(await client.exists('other')).toBe(true);
  expect(await client.count('session:*')).toBe(2);
  expect(await client.count()).toBe(3);
  expect(await client.delete('other')).toBe(true);
  expect(await client.delete('other')).toBe(false);
});

it('rejects an invalid key, value, pattern or lifetime before the driver is called', async () => {
  const { driver, store } = memoryKeyValueDriver();
  await using typed = await keyValueClient(driver, {});
  // What a caller that ignores the types, or plain JavaScript, can pass.
  const client: {
    get(key: unknown): Promise<unknown>;
    set(key: unknown, value: unknown, options?: unknown): Promise<void>;
    count(pattern: unknown): Promise<number>;
  } = typed;
  await expect(client.set('', 'v')).rejects.toThrow('non-empty string');
  await expect(client.get('')).rejects.toThrow('non-empty string');
  await expect(client.set('k', 1)).rejects.toThrow('must be a string');
  for (const ttlSeconds of [0, -1, 1.5, Number.NaN])
    await expect(client.set('k', 'v', { ttlSeconds })).rejects.toThrow('whole number');
  await expect(client.count(1)).rejects.toThrow('pattern');
  expect(store.size).toBe(0);
});

it('closes the connection once, however often the client is disposed', async () => {
  const { driver, log } = memoryKeyValueDriver();
  const client = await keyValueClient(driver, {});
  await client[Symbol.asyncDispose]();
  await client[Symbol.asyncDispose]();
  expect(log.closes).toBe(1);
});

it('fails to open with the message of the driver', async () => {
  const { driver, log } = memoryKeyValueDriver();
  log.failWith = new Error('refused');
  await expect(keyValueClient(driver, {})).rejects.toThrow('refused');
});

it('builds a driver from a spec and closes the native connection once', async () => {
  const calls: string[] = [];
  const spec: KeyValueDriverSpec<null> = {
    name: 'fake',
    connect: async () => null,
    close: async () => {
      calls.push('close');
    },
    get: async () => 'x',
    set: async () => {},
    delete: async () => true,
    exists: async () => true,
    scan: async () => ['k'],
    ttl: async () => undefined,
  };
  const connection = await defineKeyValueDriver(spec).connect(
    {},
    { signal: new AbortController().signal },
  );
  expect(await connection.get('k')).toBe('x');
  await connection[Symbol.asyncDispose]();
  await connection[Symbol.asyncDispose]();
  expect(calls).toEqual(['close']);
});
