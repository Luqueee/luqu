import { external } from '../../../src';
import { expect, it } from 'vitest';
import { tinfra } from '../../../src/runtime/environment';
import type { Runner } from '../../../src/runtime/environment';

const lq = tinfra.bind('db', external({ url: 'postgres://db' }));

/** A runner that records its calls and runs the file by hand, like a real one does. */
function fake(outputs: ReturnType<Runner['outputs']>) {
  const tests: { name: string; options: object; fn: () => unknown; kind: string }[] = [];
  const hooks: { after?: () => unknown } = {};
  const declare = (kind: string) => (name: string, options: object, fn: () => unknown) => {
    tests.push({ name, options, fn, kind });
  };
  const runner: Runner<{ timeout?: number }> = {
    test: Object.assign(declare('test'), { skip: declare('skip'), only: declare('only') }),
    afterAll: (fn) => (hooks.after = fn),
    outputs: () => outputs,
  };
  return { runner, tests, hooks };
}

it('opens only what the declared tests need, once per file, and hands each test its values', async () => {
  const { runner, tests, hooks } = fake({ db: { url: 'postgres://shared' } });
  const test = lq.bind('unused', external({ url: 'http://skipped' })).test(runner);
  const seen: unknown[] = [];
  test('a', { needs: ['db'], timeout: 5 }, (values) => seen.push(values.db.url));
  test.skip('b', { needs: ['unused'] }, () => {});
  expect(tests.map((t) => [t.name, t.kind])).toEqual([
    ['a', 'test'],
    ['b', 'skip'],
  ]);
  expect(tests[0]?.options).toMatchObject({ timeout: 5 });
  await tests[0]?.fn();
  await hooks.after?.();
  expect(seen).toEqual(['postgres://shared']);
});

it('fails with a clear message outside tinfra test', async () => {
  const { runner, tests } = fake(undefined);
  lq.test(runner)('a', { needs: ['db'] }, () => {});
  await expect(async () => tests[0]?.fn()).rejects.toThrow('tinfra test');
});

it('releases the test scope when the body fails', async () => {
  const closed: string[] = [];
  const { runner, tests } = fake({ db: { url: 'x' } });
  const withValue = lq.value(
    'conn',
    () => ({ [Symbol.asyncDispose]: async () => void closed.push('conn') }),
    { scope: 'test', needs: ['db'] },
  );
  withValue.test(runner)('a', { needs: ['conn'] }, () => {
    throw new Error('boom');
  });
  await expect(async () => tests[0]?.fn()).rejects.toThrow('boom');
  expect(closed).toEqual(['conn']);
});

it('opens the resources of tests declared after the first one: nothing is opened before a test runs', async () => {
  const two = lq.bind('cache', external({ url: 'redis://cache' }));
  const { runner, tests } = fake({ db: { url: 'x' }, cache: { url: 'y' } });
  const test = two.test(runner);
  const seen: string[] = [];
  test('first', { needs: ['db'] }, ({ db }) => seen.push(db.url));
  test('second', { needs: ['cache'] }, ({ cache }) => seen.push(cache.url));
  await tests[0]?.fn();
  await tests[1]?.fn();
  expect(seen).toEqual(['x', 'y']);
});

it('reuses values across standalone requests and disposes them after a failure', async () => {
  const { runner, tests } = fake(undefined);
  const closed: object[] = [];
  const local = lq.value('conn', ({ db }) => ({ db }), {
    scope: 'test',
    needs: ['db'],
    dispose: (value) => {
      closed.push(value);
    },
  });
  let saved: object | undefined;
  local.test(runner)('standalone', async ({ use }) => {
    const connection = await use('conn');
    const [db, reused] = await use(['db', 'conn']);
    expect(db).toBe(connection.db);
    expect(reused).toBe(connection);
    saved = connection;
    throw new Error('test failure');
  });
  await expect(async () => tests[0]?.fn()).rejects.toThrow('test failure');
  expect(closed).toEqual([saved]);
});

it('reuses a test-scoped factory client across standalone requests', async () => {
  const { runner, tests } = fake(undefined);
  let created = 0;
  const closed: number[] = [];
  const project = lq.bind('site', external({ url: 'u' }), {
    clientScope: 'test',
    client: async () => {
      const id = ++created;
      return { id, [Symbol.asyncDispose]: async () => void closed.push(id) };
    },
  });
  project.test(runner)('standalone', async ({ use }) => {
    const site = await use('site');
    const [db, again] = await use(['db', 'site']);
    expect(db.url).toBe('postgres://db');
    expect(again.client).toBe(site.client);
  });
  await tests[0]?.fn();
  expect(created).toBe(1);
  expect(closed).toEqual([1]);
});
