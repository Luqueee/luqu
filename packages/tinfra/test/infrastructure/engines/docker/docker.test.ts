import { describe, expect, it } from 'vitest';
import { docker } from '../../../../src/infrastructure/engines/docker';

describe('docker', () => {
  it('fails the first start when the reaper cannot start, naming the opt-out', async () => {
    const runtime = docker({ binary: '/nonexistent/tinfra-docker' });
    await expect(
      runtime.run(
        { image: 'busybox:1.36', ports: [], labels: {} },
        { signal: AbortSignal.timeout(5000) },
      ),
    ).rejects.toThrow('reaper: false');
  });

  it('skips the reaper with reaper: false', async () => {
    const runtime = docker({ binary: '/nonexistent/tinfra-docker', reaper: false });
    await expect(
      runtime.run(
        { image: 'busybox:1.36', ports: [], labels: {} },
        { signal: AbortSignal.timeout(5000) },
      ),
    ).rejects.toThrow(/ENOENT/);
  });

  it('forwards the binary of the cli transport', async () => {
    const runtime = docker({ binary: '/nonexistent/tinfra-docker' });
    await expect(runtime.listByLabel({ key: 'tinfra', value: 'x' })).rejects.toThrow(
      /tinfra-docker/,
    );
  });

  it('rejects a transport it does not implement instead of falling back', () => {
    expect(() => {
      Reflect.apply(docker, undefined, [{ via: 'testcontainers' }]);
    }).toThrow('Unsupported docker transport: testcontainers');
  });
});
