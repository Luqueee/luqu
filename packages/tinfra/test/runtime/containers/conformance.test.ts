import { createServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runContainerConformance } from '../../../src/runtime/containers';
import type { ContainerRuntime } from '../../../src/runtime/containers';

function fake(
  port: number,
  options: { ignoreLabels?: boolean; leak?: boolean; ignorePinned?: boolean } = {},
): ContainerRuntime {
  const containers = new Map<string, string>();
  return {
    async run(spec, { signal }) {
      if (spec.pull === 'never' && spec.image !== 'tinfra-build:fake')
        throw new Error(`Image ${spec.image} is missing`);
      const id = 'container';
      const label = spec.labels['tinfra.conformance'] ?? '';
      containers.set(id, label);
      await Promise.resolve();
      if (signal.aborted) {
        if (!options.leak) containers.delete(id);
        throw signal.reason;
      }
      return {
        id,
        host: '127.0.0.1',
        ports: { 8080: options.ignorePinned ? port : (spec.hostPorts?.[8080] ?? port) },
        async exec(command) {
          if (command[0] === 'find')
            return { exitCode: 0, stdout: '/ctx/Dockerfile\n/ctx/keep.txt\n/ctx/sub/keep.txt\n' };
          return { exitCode: 7, stdout: 'conformance' };
        },
        async logs() {
          return '';
        },
        async remove() {
          containers.delete(id);
        },
      };
    },
    async build({ context }) {
      if ((await readFile(join(context, 'Dockerfile'), 'utf8')).includes('exit 1'))
        throw new Error('Docker build failed\ntinfra-build-marker');
      return 'tinfra-build:fake';
    },
    async list(key) {
      return options.ignoreLabels
        ? []
        : [...containers].map(([id, value]) => ({
            id,
            value: key === 'tinfra.conformance' ? value : '',
          }));
    },
    async removeAll(ids) {
      for (const id of ids) containers.delete(id);
    },
    async listByLabel(label) {
      return options.ignoreLabels
        ? []
        : [...containers].filter(([, value]) => value === label.value).map(([id]) => id);
    },
  };
}

describe('container conformance', () => {
  it('passes a conforming runtime and catches ignored labels', async () => {
    const server = createServer((socket) => socket.end());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('No server port');
      for (const check of runContainerConformance(fake(address.port))) await check.run();
      const check = runContainerConformance(fake(address.port, { ignoreLabels: true }))[0];
      if (!check) throw new Error('Missing check');
      await expect(check.run()).rejects.toThrow('label was not applied');
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  it('catches leaked containers after abort', async () => {
    const check = runContainerConformance(fake(1, { leak: true }))[1];
    if (!check) throw new Error('Missing check');
    await expect(check.run()).rejects.toThrow('leaked');
  });

  it('catches a runtime that ignores a pinned host port', async () => {
    const check = runContainerConformance(fake(1, { ignorePinned: true }))[2];
    if (!check) throw new Error('Missing check');
    await expect(check.run()).rejects.toThrow('Expected pinned host port');
  });
});
