import { expect, it, vi } from 'vitest';
import { loopbackContainer } from '../../../../../src/infrastructure/engines/testcontainers/api/adapter';

const state = vi.hoisted(() => ({ bindings: {} }));
vi.mock('testcontainers', () => {
  class GenericContainer {
    protected hostConfig = { PortBindings: {} };
    withWaitStrategy() {
      return this;
    }
    withExposedPorts(..._ports: unknown[]) {
      return this;
    }
    async start() {
      state.bindings = this.hostConfig.PortBindings;
    }
  }
  return { GenericContainer };
});

it('passes loopback bindings for random and pinned ports to Docker', async () => {
  const library = await import('testcontainers');
  const container = loopbackContainer(library, 'image').withExposedPorts(80, {
    container: 81,
    host: 12345,
  });
  await container.start();
  expect(state.bindings).toEqual({
    '80/tcp': [{ HostIp: '127.0.0.1', HostPort: '0' }],
    '81/tcp': [{ HostIp: '127.0.0.1', HostPort: '12345' }],
  });
});
