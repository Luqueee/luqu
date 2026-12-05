import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Effect } from 'effect';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withSession } from '../../src/execution';
import { service } from '../../src/processes';
import { spawnService, stopService } from '../../src/processes/child';

let dir = '';
beforeAll(async () => void (dir = await mkdtemp(join(tmpdir(), 'luqu-group-'))));
afterAll(() => rm(dir, { recursive: true, force: true }));

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function gone(pid: number): Promise<boolean> {
  for (let waited = 0; waited < 2000; waited += 25) {
    if (!alive(pid)) return true;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  return !alive(pid);
}

// A launcher, like `npm run` or `make run`: it starts the real server as a child.
const launcher = (file: string, options: string) => `
const { spawn } = require('node:child_process');
const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit'${options} });
require('node:fs').writeFileSync(${JSON.stringify(file)}, String(child.pid));
const server = require('node:http').createServer((q, r) => r.end('ok')).listen(0, '127.0.0.1', () =>
  console.log('LUQU_READY http://127.0.0.1:' + server.address().port));
`;

describe('stopping a service', () => {
  it('stops what the launcher started too', async () => {
    const file = join(dir, 'server.pid');
    const api = service({
      command: [process.execPath, '-e', launcher(file, '')],
      ready: { type: 'tcp', timeoutMs: 3000 },
    });
    await withSession({ api }, async () => {});
    expect(await gone(Number(await readFile(file, 'utf8')))).toBe(true);
  });

  it('closes the output a descendant that left the group still holds', async () => {
    const file = join(dir, 'escaped.pid');
    const child = spawnService({
      cwd: dir,
      command: [process.execPath, '-e', launcher(file, ', detached: true')],
      ready: { type: 'tcp' },
    });
    await child.marker;
    await Effect.runPromise(stopService(child));
    expect(child.process.stdout?.destroyed).toBe(true);
    process.kill(Number(await readFile(file, 'utf8')), 'SIGKILL');
  });
});
