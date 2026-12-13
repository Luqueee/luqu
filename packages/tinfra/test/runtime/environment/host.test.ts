import { external, ref } from '../../../src';
import type { Resource } from '../../../src';
import { describe, expect, it } from 'vitest';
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
