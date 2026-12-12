import { createServer } from 'node:net';
import { describe, expect, it } from 'vitest';
import { fillPort, freePort, wantsPort } from '../../../../src/runtime/providers/processes/port';

describe('port placeholder', () => {
  it('is found in any string and replaced everywhere', () => {
    expect(wantsPort(['serve', '--port', '{port}'])).toBe(true);
    expect(wantsPort(['serve', '--port', '8080'])).toBe(false);
    expect(fillPort('127.0.0.1:{port}/{port}', 4321)).toBe('127.0.0.1:4321/4321');
  });

  it('hands out a loopback port that can be bound right away', async () => {
    const port = await freePort();
    await new Promise<void>((resolve, reject) => {
      const server = createServer().once('error', reject);
      server.listen(port, '127.0.0.1', () => server.close(() => resolve()));
    });
    expect(port).toBeGreaterThan(0);
  });
});
