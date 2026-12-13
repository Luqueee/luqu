import { describe, expect, it } from 'vitest';
import { validate } from '../../../../src/project/setup/check';
import { plan, ref, secret } from '../../../../src/project/setup/manifest';
import type { Manifest } from '../../../../src/project/setup/manifest';

const health = { type: 'http', path: '/health' } as const;
const codes = (manifest: Manifest) => validate(manifest).map((problem) => problem.code);

const valid = plan()
  .database('db', { engine: 'postgres', database: 'shop' })
  .container('mongo', { image: 'mongo:7', port: 27017, expose: { url: 'mongodb://{host}:{port}' } })
  .service('api', {
    cwd: 'services/api',
    command: ['./api'],
    env: {
      PORT: '{port}',
      DB: ref('db', 'url'),
      MONGO: ref('mongo', 'url'),
      TOKEN: secret('API_TOKEN'),
    },
    ready: health,
  });

describe('validate', () => {
  it('accepts a sound manifest', () => {
    expect(validate(valid)).toEqual([]);
  });

  it('rejects fixed ports with placeholders or started readiness', () => {
    const base = { command: ['server'], ready: health, port: 4173 };
    expect(codes(plan().service('web', { ...base, command: ['server', '{port}'] }))).toContain(
      'fixed-port-placeholder',
    );
    expect(codes(plan().service('web', { ...base, env: { PORT: '{port}' } }))).toContain(
      'fixed-port-placeholder',
    );
    expect(codes(plan().service('web', { ...base, ready: { type: 'started' } }))).toContain(
      'fixed-port-ready',
    );
    expect(
      codes(plan().service('web', { command: ['server', '{port}'], ready: health })),
    ).not.toContain('fixed-port-placeholder');
  });

  it('gives every problem a code, what is wrong and what to change', () => {
    const problems = validate(plan().service('Bad Name', { command: [], ready: health }));
    expect(problems.length).toBeGreaterThan(1);
    for (const problem of problems) {
      expect(problem.code).not.toBe('');
      expect(problem.message).not.toBe('');
      expect(problem.hint).not.toBe('');
    }
  });

  it('rejects an empty manifest', () => {
    expect(codes(plan())).toEqual(['empty-manifest']);
  });

  it('rejects unsafe and repeated names', () => {
    const base = { command: ['x'], ready: health } as const;
    for (const name of ['__proto__', 'constructor', 'prototype', 'Api', '1api', 'a_b', ''])
      expect(codes(plan().service(name, base)), name).toContain('bad-name');
    expect(codes(plan().service('api', base).service('api', base))).toEqual(['duplicate-name']);
  });

  it('rejects references to bindings and outputs that do not exist', () => {
    const base = { command: ['x'], ready: health } as const;
    const missing = plan().service('api', { ...base, env: { A: ref('db', 'url') } });
    expect(validate(missing).map((p) => p.message)).toEqual([
      'api: refers to "db", which is not declared',
    ]);
    const output = plan()
      .database('db', { engine: 'redis' })
      .service('api', { ...base, env: { A: ref('db', 'password') } });
    expect(validate(output)[0]?.hint).toBe('Its outputs are host, port, address, url');
  });

  it('rejects a cycle and names the bindings in it', () => {
    const manifest = plan()
      .container('a', { image: 'x', env: { B: ref('b', 'host') } })
      .container('b', { image: 'x', env: { A: ref('a', 'host') } });
    expect(validate(manifest).map((p) => p.message)).toEqual([
      'Bindings depend on each other: a -> b -> a',
    ]);
    expect(codes(plan().container('a', { image: 'x', env: { A: ref('a', 'host') } }))).toEqual([
      'cycle',
    ]);
  });

  it('accepts a service whose database is isolated per test', () => {
    const manifest = plan()
      .database('db', { engine: 'postgres', isolate: 'test' })
      .service('api', { command: ['x'], env: { D: ref('db', 'url') }, ready: health });
    expect(validate(manifest)).toEqual([]);
  });
});

describe('validate binding fields', () => {
  it('rejects a database engine Tinfra has no resource for and suggests a container', () => {
    const [problem] = validate(plan().database('docs', { engine: 'mongo' }));
    expect(problem?.code).toBe('unsupported-engine');
    expect(problem?.hint).toContain('.container("docs", { image: "mongo:<version>"');
    expect(codes(plan().database('cache', { engine: 'redis', isolate: 'test' }))).toEqual([
      'engine-option',
    ]);
  });

  it('rejects absolute paths and paths that leave the project, with either separator', () => {
    const base = { command: ['x'], ready: health } as const;
    for (const cwd of ['/srv/app', 'C:\\app', 'c:/app'])
      expect(codes(plan().service('a', { ...base, cwd })), cwd).toEqual(['absolute-path']);
    for (const cwd of ['../other', 'a/../../b', '..\\other'])
      expect(codes(plan().service('a', { ...base, cwd })), cwd).toEqual(['path-escape']);
    expect(
      codes(plan().container('c', { build: { context: '.', dockerfile: '../Dockerfile' } })),
    ).toEqual(['path-escape']);
    expect(codes(plan().service('a', { ...base, cwd: 'services\\api' }))).toEqual([]);
  });

  it('rejects malformed fields', () => {
    const cases: [string, Manifest][] = [
      ['image-or-build', plan().container('c', {})],
      ['image-or-build', plan().container('c', { image: 'x', build: { context: '.' } })],
      ['bad-port', plan().container('c', { image: 'x', port: 70000 })],
      ['bad-env-name', plan().container('c', { image: 'x', env: { 'A-B': 'x' } })],
      ['bad-secret-name', plan().container('c', { image: 'x', env: { A: secret('token') } })],
      [
        'bad-ready',
        plan().service('a', { command: ['x'], ready: { type: 'http', path: 'health' } }),
      ],
      ['bad-ready', plan().service('a', { command: ['x'], ready: { type: 'tcp', timeoutMs: -1 } })],
      ['empty-command', plan().service('a', { command: [], ready: health })],
      ['bad-expose', plan().container('c', { image: 'x', expose: { host: '{host}' } })],
      ['bad-expose', plan().container('c', { image: 'x', expose: { url: 'http://{hostname}' } })],
    ];
    for (const [code, manifest] of cases) expect(codes(manifest)).toContain(code);
  });
});
