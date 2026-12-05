import { createServer } from 'node:net';
import type { Server } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContainerRuntime, ContainerSpec } from '@luqu/runtime';
import { dockerSocket, startReaper } from '../../src/reaper';

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
  vi.unstubAllEnvs();
});

/** A stand-in for Ryuk: it answers whatever it receives and remembers it. */
async function ryuk(answer: string) {
  const received: string[] = [];
  const server = createServer((socket) => {
    socket.on('data', (data) => {
      received.push(String(data));
      socket.write(answer);
    });
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  if (typeof address !== 'object' || address === null) throw new Error('No address');
  return { port: address.port, received };
}

function runtimeFor(port: number, run: (spec: ContainerSpec) => void, removed: string[]) {
  const runtime: ContainerRuntime = {
    async run(spec) {
      run(spec);
      return {
        id: 'reaper',
        host: '127.0.0.1',
        ports: { 8080: port },
        exec: async () => ({ exitCode: 0, stdout: '' }),
        logs: async () => '',
        remove: async () => void removed.push('reaper'),
      };
    },
    build: async () => 'built',
    listByLabel: async () => [],
    list: async () => [],
    removeAll: async () => {},
  };
  return runtime;
}

describe('startReaper', () => {
  it('mounts the socket, registers the label and resolves on ACK', async () => {
    const fake = await ryuk('ACK\n');
    const specs: ContainerSpec[] = [];
    await startReaper(
      runtimeFor(fake.port, (spec) => specs.push(spec), []),
      { socket: '/run/docker.sock', process: 'p1', signal: AbortSignal.timeout(5000) },
    );
    expect(specs[0]?.binds).toEqual({ '/run/docker.sock': '/var/run/docker.sock' });
    expect(specs[0]?.autoRemove).toBe(true);
    expect(specs[0]?.image).toMatch(/^testcontainers\/ryuk:/);
    expect(fake.received).toEqual(['label=luqu.process=p1\r\n']);
  });

  it('removes the reaper and rejects when it does not acknowledge', async () => {
    const fake = await ryuk('NOPE\n');
    const removed: string[] = [];
    await expect(
      startReaper(
        runtimeFor(fake.port, () => {}, removed),
        { socket: '/s', process: 'p2', signal: AbortSignal.timeout(5000) },
      ),
    ).rejects.toThrow('The reaper answered');
    expect(removed).toEqual(['reaper']);
  });

  it('rejects when the signal aborts before the acknowledgement', async () => {
    const silent = createServer(() => {});
    servers.push(silent);
    await new Promise<void>((done) => silent.listen(0, '127.0.0.1', done));
    const address = silent.address();
    if (typeof address !== 'object' || address === null) throw new Error('No address');
    const removed: string[] = [];
    await expect(
      startReaper(
        runtimeFor(address.port, () => {}, removed),
        { socket: '/s', process: 'p3', signal: AbortSignal.timeout(200) },
      ),
    ).rejects.toThrow();
    expect(removed).toEqual(['reaper']);
  });
});

describe('startReaper before the reaper listens', () => {
  it('retries until it answers', async () => {
    let connections = 0;
    const server = createServer((socket) => {
      connections += 1;
      if (connections === 1) socket.destroy();
      else socket.on('data', () => socket.write('ACK\n'));
    });
    servers.push(server);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const address = server.address();
    if (typeof address !== 'object' || address === null) throw new Error('No address');
    await startReaper(
      runtimeFor(address.port, () => {}, []),
      { socket: '/s', process: 'p4', signal: AbortSignal.timeout(5000) },
    );
    expect(connections).toBe(2);
  });
});

describe('dockerSocket', () => {
  it('defaults to the standard socket', () => {
    vi.stubEnv('DOCKER_HOST', '');
    expect(dockerSocket()).toBe('/var/run/docker.sock');
  });

  it('follows a Unix DOCKER_HOST and an explicit socketPath', () => {
    vi.stubEnv('DOCKER_HOST', 'unix:///home/me/docker.sock');
    expect(dockerSocket()).toBe('/home/me/docker.sock');
    expect(dockerSocket({ socketPath: '/other.sock' })).toBe('/other.sock');
  });

  it('refuses a daemon a bind mount cannot reach', () => {
    vi.stubEnv('DOCKER_HOST', 'tcp://10.0.0.5:2375');
    expect(() => dockerSocket()).toThrow('is not a Unix socket');
    expect(() => dockerSocket({ host: 'build.example' })).toThrow('is remote');
  });
});
