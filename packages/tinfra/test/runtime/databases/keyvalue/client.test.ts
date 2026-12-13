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

it('publishes and subscribes through any driver that offers it', async () => {
  const { driver } = memoryKeyValueDriver();
  await using client = await keyValueClient(driver, {});
  await using inbox = await client.subscribe(['events:greeter', 'audit:*']);
  expect(await client.channels('events:*')).toEqual(['events:greeter']);
  expect(await client.publish('events:greeter', 'a')).toBe(1);
  expect(await client.publish('audit:x', 'b')).toBe(1);
  expect(await client.publish('events:other', 'c')).toBe(0);
  const seen: unknown[] = [];
  for await (const message of inbox) {
    seen.push(message);
    if (seen.length === 2) break;
  }
  expect(seen).toEqual([
    { channel: 'events:greeter', message: 'a' },
    { channel: 'audit:x', message: 'b' },
  ]);
});

it('checks publish and subscribe arguments, and says when the store has no publish/subscribe', async () => {
  const { driver } = memoryKeyValueDriver();
  await using typed = await keyValueClient(driver, {});
  const client: {
    publish(channel: unknown, message: unknown): Promise<number>;
    subscribe(channels: unknown): Promise<unknown>;
  } = typed;
  await expect(client.publish('', 'm')).rejects.toThrow('channel must be a non-empty string');
  await expect(client.publish('c', 1)).rejects.toThrow('message must be a string');
  await expect(client.subscribe([])).rejects.toThrow('at least one channel');
  await expect(client.subscribe(['ok', ''])).rejects.toThrow('channel must be a non-empty string');
});

it('says so when the store has no publish/subscribe', async () => {
  const spec: KeyValueDriverSpec<null> = {
    name: 'bare',
    connect: async () => null,
    close: async () => undefined,
    get: async () => undefined,
    set: async () => undefined,
    delete: async () => false,
    exists: async () => false,
    scan: async () => [],
    ttl: async () => undefined,
  };
  await using client = await keyValueClient(defineKeyValueDriver(spec), {});
  await expect(client.publish('c', 'm')).rejects.toThrow('does not support publish/subscribe');
  await expect(client.channels()).rejects.toThrow('does not support publish/subscribe');
  await expect(client.subscribe(['c'])).rejects.toThrow('does not support publish/subscribe');
});

it('ends the subscriptions of a client when the client is disposed, and reads a subscription once', async () => {
  const { driver } = memoryKeyValueDriver();
  const client = await keyValueClient(driver, {});
  const inbox = await client.subscribe(['c']);
  const reading = (async () => {
    for await (const _ of inbox) return 'message';
    return 'ended';
  })();
  await client[Symbol.asyncDispose]();
  expect(await reading).toBe('ended');
  expect(() => inbox[Symbol.asyncIterator]()).toThrow('once');
});

it('fails a reader that falls too far behind instead of growing without bound', async () => {
  const { driver } = memoryKeyValueDriver();
  await using client = await keyValueClient(driver, {});
  await using inbox = await client.subscribe(['c']);
  for (let index = 0; index < 10_001; index += 1) await client.publish('c', String(index));
  await expect(inbox[Symbol.asyncIterator]().next()).rejects.toThrow('buffer exceeded');
});
