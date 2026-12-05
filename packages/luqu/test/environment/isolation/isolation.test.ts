import { createServer } from 'node:http';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { LuquError, external, ref } from '@luqu/runtime';
import type { Isolation, Resource } from '@luqu/runtime';
import { http } from '@luqu/http';
import { describe, expect, it } from 'vitest';
import { luqu } from '../../../src/environment';

type Outputs = { url: string };

/** An owned resource that can isolate itself and records every step in `log`. */
function database(
  log: string[],
  options: { port?: boolean; ownership?: 'owned' | 'borrowed'; url?: string } = {},
): Resource<Outputs> {
  let copies = 0;
  const isolation: Isolation = {
    async prepare(outputs, { session }) {
      log.push('prepare');
      return {
        outputs: { ...outputs, template: `${session.length > 0}` },
        release: async () => void log.push('release template'),
      };
    },
    async fork(outputs, { scope }) {
      const id = ++copies;
      log.push(`fork ${scope} ${id} from ${outputs['template']}`);
      return {
        outputs: { url: `${outputs['url']}/copy${id}` },
        release: async () => void log.push(`release copy${id}`),
      };
    },
  };
  return {
    kind: 'database',
    config: {},
    inputs: {},
    ...(options.port === false ? {} : { isolation }),
    provider: {
      kind: 'database',
      ownership: options.ownership ?? 'owned',
      outputs: ['url'],
      async acquire() {
        log.push('acquire');
        return {
          outputs: { url: options.url ?? 'db' },
          ready: async () => {},
          release: async () => void log.push('release db'),
        };
      },
    },
  };
}

async function serve(answer: string) {
  const server = createServer((_req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(answer));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const url = typeof address === 'object' && address ? `http://127.0.0.1:${address.port}` : '';
  return { url, close: () => new Promise((resolve) => server.close(resolve)) };
}

describe('isolation', () => {
  it('gives each test its own copy, removed when the test closes', async () => {
    const log: string[] = [];
    const lq = luqu.bind('db', database(log), { isolate: 'test' });
    await using session = await lq.session(['db']);
    const first = await session.test(['db']);
    const second = await session.test(['db']);
    expect(first.values.db.url).toBe('db/copy1');
    expect(second.values.db.url).toBe('db/copy2');
    await first.close();
    expect(log).toEqual([
      'acquire',
      'prepare',
      'fork test 1 from true',
      'fork test 2 from true',
      'release copy1',
    ]);
  });

  it('prepares once per session and removes everything, copies first, when it closes', async () => {
    const log: string[] = [];
    const lq = luqu.bind('db', database(log), { isolate: 'test' });
    const session = await lq.session(['db']);
    await session.test(['db']);
    await session.close();
    expect(log).toEqual([
      'acquire',
      'prepare',
      'fork test 1 from true',
      'release copy1',
      'release template',
      'release db',
    ]);
  });

  it('gives each suite one copy that its tests share', async () => {
    const log: string[] = [];
    const lq = luqu.bind('db', database(log), { isolate: 'suite' });
    await using session = await lq.session(['db']);
    const suite = await session.suite(['db']);
    const test = await suite.test(['db']);
    const other = await session.suite(['db']);
    expect(test.values.db.url).toBe('db/copy1');
    expect(suite.values.db.url).toBe('db/copy1');
    expect(other.values.db.url).toBe('db/copy2');
    await test.close();
    expect(log.filter((line) => line.startsWith('fork'))).toHaveLength(2);
    expect(log).not.toContain('release copy1');
  });

  it('prepares in the host and forks in a worker that only attaches to the outputs', async () => {
    const hostLog: string[] = [];
    const workerLog: string[] = [];
    const host = await luqu.bind('db', database(hostLog), { isolate: 'test' }).host();
    const worker = luqu.bind('db', database(workerLog), { isolate: 'test' });
    {
      await using session = await worker.session(['db'], { outputs: host.outputs });
      await using test = await session.test(['db']);
      expect(test.values.db.url).toBe('db/copy1');
    }
    expect(workerLog).toEqual(['fork test 1 from true', 'release copy1']);
    await host.close();
    expect(hostLog).toEqual(['acquire', 'prepare', 'release template', 'release db']);
  });

  it('keeps isolation when the resource is redefined with with()', async () => {
    const log: string[] = [];
    const lq = luqu.bind('db', database([]), { isolate: 'test' }).with({ db: database(log) });
    await using session = await lq.session(['db']);
    await using test = await session.test(['db']);
    expect(test.values.db.url).toBe('db/copy1');
  });

  it('does nothing without isolate', async () => {
    const log: string[] = [];
    await using session = await luqu.bind('db', database(log)).session(['db']);
    await using test = await session.test(['db']);
    expect(test.values.db.url).toBe('db');
    expect(log).toEqual(['acquire']);
  });
});

describe('isolation of a resource with a client', () => {
  const text: StandardSchemaV1<unknown, string> = {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate: (value) =>
        typeof value === 'string' ? { value } : { issues: [{ message: 'Expected a string' }] },
    },
  };
  const contract = http.define({ hello: { method: 'GET', path: '/hello', response: text } });

  it('builds the client from the private copy, not from the shared outputs', async () => {
    const shared = await serve('shared');
    const copy = await serve('private');
    const resource: Resource<Outputs> = {
      ...database([], { url: shared.url }),
      isolation: {
        prepare: async (outputs) => ({ outputs, release: async () => {} }),
        fork: async () => ({ outputs: { url: copy.url }, release: async () => {} }),
      },
    };
    try {
      const lq = luqu.bind('api', resource, { contract, isolate: 'test' });
      await using session = await lq.session(['api']);
      await using test = await session.test(['api']);
      expect(await test.values.api.client.call('hello')).toBe('private');
    } finally {
      await Promise.all([shared.close(), copy.close()]);
    }
  });
});

const noop: Isolation = {
  prepare: async (outputs) => ({ outputs, release: async () => {} }),
  fork: async (outputs) => ({ outputs, release: async () => {} }),
};

describe('isolation that cannot work', () => {
  it('refuses a resource that cannot isolate itself', async () => {
    const lq = luqu.bind('db', database([], { port: false }), { isolate: 'test' });
    const error = await lq.session(['db']).catch((cause: unknown) => cause);
    expect(error).toMatchObject({ code: 'isolation_unsupported' });
    expect(String(error)).toContain('cannot isolate itself');
  });

  it('refuses a borrowed resource before anything is created', async () => {
    const log: string[] = [];
    const lq = luqu.bind('db', database(log, { ownership: 'borrowed' }), { isolate: 'test' });
    await expect(lq.session(['db'])).rejects.toMatchObject({ code: 'isolation_unsupported' });
    expect(log).toEqual([]);
  });

  it('refuses a resource redefined with external()', async () => {
    const lq = luqu
      .bind('db', database([]), { isolate: 'test' })
      .with({ db: { ...external({ url: 'db' }), isolation: noop } });
    await expect(lq.session(['db'])).rejects.toMatchObject({ code: 'isolation_unsupported' });
  });

  it('names the resource that depends on an isolated one, before anything starts', async () => {
    const log: string[] = [];
    const lq = luqu
      .bind('db', database(log), { isolate: 'test' })
      .bind('api', ({ db }) => ({ ...external({ url: '' }), inputs: { DB: ref(db, 'url') } }));
    const error = await lq.session(['api']).catch((cause: unknown) => cause);
    expect(error).toMatchObject({ code: 'isolation_unsupported' });
    expect(String(error)).toContain('"api"');
    expect(log).toEqual([]);
  });

  it('refuses a longer-lived value that needs an isolated binding, and says why', () => {
    const lq = luqu.bind('db', database([]), { isolate: 'test' });
    const declare = () => lq.value('seed', ({ db }) => db.url, { scope: 'suite', needs: ['db'] });
    expect(declare).toThrow(LuquError);
    expect(declare).toThrow('for every test');
  });
});
