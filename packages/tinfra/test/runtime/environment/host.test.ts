import { external, ref } from '../../../src';
import type { Resource } from '../../../src';
import { describe, expect, it, vi } from 'vitest';
import { tinfra } from '../../../src/runtime/environment';

/** An owned resource that records its lifecycle in `log`. */
function owned(log: string[], name: string): Resource<{ url: string }> {
  return {
    kind: 'probe',
    config: {},
    inputs: {},
    provider: {
      kind: 'probe',
      ownership: 'owned',
      outputs: ['url'],
      async acquire() {
        log.push(`acquire ${name}`);
        return {
          outputs: { url: `url:${name}` },
          ready: async () => {},
          release: async () => {
            log.push(`release ${name}`);
          },
        };
      },
    },
  };
}

function project(log: string[]) {
  return tinfra
    .bind('db', owned(log, 'db'))
    .bind('cache', owned(log, 'cache'))
    .bind('api', ({ db }) => ({
      ...external({ seen: '' }),
      inputs: { DB: ref(db, 'url') },
    }))
    .value('users', ({ db }) => ({ via: db.url }), { scope: 'test', needs: ['db'] });
}

describe('host and attach', () => {
  it('acquires every resource, hands out serializable outputs and releases on close', async () => {
    const log: string[] = [];
    const host = await project(log).host();
    expect(JSON.parse(JSON.stringify(host.outputs))).toEqual(host.outputs);
    expect(Object.keys(host.outputs).toSorted()).toEqual(['api', 'cache', 'db']);
    await host.close();
    await host.close();
    expect(log).toEqual(['acquire db', 'acquire cache', 'release cache', 'release db']);
  });

  it('acquires only what the names need when given names', async () => {
    const log: string[] = [];
    await using host = await project(log).host(['users']);
    expect(Object.keys(host.outputs)).toEqual(['db']);
    expect(log).toEqual(['acquire db']);
  });

  it('lets another process attach to the outputs without starting or releasing anything', async () => {
    const hostLog: string[] = [];
    const host = await project(hostLog).host();
    const workerLog: string[] = [];
    const worker = project(workerLog);
    {
      await using env = await worker.start(['users', 'db'], { outputs: host.outputs });
      expect(env.users.via).toBe('url:db');
      expect(env.db.url).toBe('url:db');
    }
    expect(workerLog).toEqual([]);
    expect(hostLog).toEqual(['acquire db', 'acquire cache']);
    await host.close();
  });

  it('says which resources the host did not acquire', async () => {
    const lq = project([]);
    await expect(lq.session(['users'], { outputs: {} })).rejects.toThrow(
      'The host did not acquire: db',
    );
  });

  it('builds session values in the attaching process and disposes them there', async () => {
    const disposed: string[] = [];
    const lq = tinfra.bind('db', owned([], 'db')).value(
      'pool',
      ({ db }) => ({
        url: db.url,
        async [Symbol.asyncDispose]() {
          disposed.push('pool');
        },
      }),
      { scope: 'session', needs: ['db'] },
    );
    const host = await lq.host();
    const session = await lq.session(['pool'], { outputs: host.outputs });
    expect(session.values.pool.url).toBe('url:db');
    await session.close();
    expect(disposed).toEqual(['pool']);
    await host.close();
  });
});

function usedBy(log: string[], name: string, answer: boolean | Error) {
  return {
    used: async (outputs: Readonly<Record<string, string>>) => {
      log.push(`check ${name} ${outputs['url']}`);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

describe('bind expect.used deadline', () => {
  it('fails a probe that never settles once the deadline passes, and still releases', async () => {
    vi.useFakeTimers();
    try {
      const log: string[] = [];
      const host = await tinfra
        .bind('sim', owned(log, 'sim'), { expect: { used: () => new Promise<boolean>(() => {}) } })
        .host();
      const closing = host.close().catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(30_000);
      const failure = await closing;
      if (!(failure instanceof Error) || !(failure.cause instanceof Error))
        throw new Error('Expected an error with a cause');
      expect(failure.message).toBe('Could not check that binding "sim" was used');
      expect(failure.cause.message).toBe('The check did not settle within 30000 ms');
      expect(log.at(-1)).toBe('release sim');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('bind expect.used', () => {
  it('checks after the tests and before the resource is released', async () => {
    const log: string[] = [];
    const host = await tinfra
      .bind('sim', owned(log, 'sim'), { expect: usedBy(log, 'sim', true) })
      .host();
    log.push('tests');
    await host.close();
    expect(log).toEqual(['acquire sim', 'tests', 'check sim url:sim', 'release sim']);
  });

  it('fails the close naming the binding and the reason, and still releases', async () => {
    const log: string[] = [];
    const host = await tinfra
      .bind('sim', owned(log, 'sim'), {
        expect: { ...usedBy(log, 'sim', false), reason: 'the Core never reached it' },
      })
      .host();
    const failure = await host.close().catch((error: unknown) => error);
    expect(failure).toEqual(
      expect.objectContaining({
        code: 'expectation_failed',
        message:
          'Binding "sim" was expected to be used during the session, but it was not: the Core never reached it',
      }),
    );
    expect(log.at(-1)).toBe('release sim');
    expect(JSON.stringify(failure)).not.toContain('url:sim');
  });

  it('skips a binding that was not started in the session', async () => {
    const log: string[] = [];
    const lq = tinfra
      .bind('sim', owned(log, 'sim'), { expect: usedBy(log, 'sim', false) })
      .bind('db', owned(log, 'db'));
    await lq.host(['db']).then((host) => host.close());
    expect(log).toEqual(['acquire db', 'release db']);
  });

  it('counts a throwing probe as a failure and keeps its cause', async () => {
    const log: string[] = [];
    const probe = new Error('connect ECONNREFUSED');
    const host = await tinfra
      .bind('sim', owned(log, 'sim'), { expect: usedBy(log, 'sim', probe) })
      .host();
    const failure = await host.close().catch((error: unknown) => error);
    expect(failure).toEqual(
      expect.objectContaining({
        code: 'expectation_failed',
        message: 'Could not check that binding "sim" was used',
        cause: probe,
      }),
    );
    expect(log.at(-1)).toBe('release sim');
  });

  it('reports every unused binding at once', async () => {
    const log: string[] = [];
    const host = await tinfra
      .bind('a', owned(log, 'a'), { expect: usedBy(log, 'a', false) })
      .bind('b', owned(log, 'b'), { expect: usedBy(log, 'b', true) })
      .bind('c', owned(log, 'c'), { expect: usedBy(log, 'c', false) })
      .host();
    const failure = await host.close().catch((error: unknown) => error);
    if (!(failure instanceof AggregateError)) throw new Error('Expected an AggregateError');
    expect(failure.errors.map((error: Error) => error.message)).toEqual([
      'Binding "a" was expected to be used during the session, but it was not',
      'Binding "c" was expected to be used during the session, but it was not',
    ]);
  });

  it('does not check when the session already failed', async () => {
    const log: string[] = [];
    const host = await tinfra
      .bind('sim', owned(log, 'sim'), { expect: usedBy(log, 'sim', false) })
      .host();
    await host.close({ failed: true });
    expect(log).toEqual(['acquire sim', 'release sim']);
  });

  it('checks when a start() scope is disposed and when a session closes', async () => {
    const log: string[] = [];
    const lq = tinfra.bind('sim', owned(log, 'sim'), { expect: usedBy(log, 'sim', false) });
    const started = await lq.start(['sim']);
    await expect(started[Symbol.asyncDispose]()).rejects.toThrow(/Binding "sim" was expected/);
    const session = await lq.session(['sim']);
    await expect(session.close({ failed: true })).resolves.toBeUndefined();
    expect(log.filter((line) => line.startsWith('check'))).toHaveLength(1);
  });

  it('cannot be combined with a resource that changes per scope', async () => {
    const log: string[] = [];
    const lq = tinfra.bind('sim', owned(log, 'sim'), {
      fresh: 'test',
      expect: usedBy(log, 'sim', true),
    });
    await expect(lq.host()).rejects.toThrow(/cannot expect to be used: it changes per test/);
  });
});
