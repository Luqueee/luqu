import { createServer } from 'node:net';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { nextAppRouter } from '@luqu/discovery-ts';
import { inspect, plan, probe, serviceFromStartPlan } from '@luqu/kit';
import { scratch } from '../scratch';

const root = scratch('.luqu-frontend-managers-');
afterAll(() => rmSync(root, { recursive: true, force: true }));

it.each([
  ['npm', 'package-lock.json'],
  ['pnpm', 'pnpm-lock.yaml'],
  ['bun', 'bun.lock'],
  ['yarn', 'yarn.lock'],
] as const)('starts and cleans up through %s', async (manager, lockfile) => {
  const project = join(root, manager);
  mkdirSync(project);
  const listener = createServer();
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  try {
    const address = listener.address();
    if (!address || typeof address === 'string') throw new Error('No TCP port');
    const port = address.port;
    const marker = join(project, 'started');
    writeFileSync(join(project, lockfile), '');
    writeFileSync(join(project, 'package.json'), JSON.stringify({ packageManager: `${manager}@1.0.0`, scripts: { dev: `node server.cjs --port ${port}` } }));
    writeFileSync(join(project, 'server.cjs'), `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'started'); require('node:http').createServer((_, res) => res.end('ok')).listen(Number(process.argv[3]), '127.0.0.1');`);
    const facts = await inspect(project);
    const result = nextAppRouter().planStart({ projectRoot: project, manager, script: 'dev', fixedPort: port, evidence: facts.frontend });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('No start plan');
    expect(result.plan.command).toEqual([manager, 'run', 'dev']);
    const manifest = plan().service('web', await serviceFromStartPlan(result.plan, project));
    expect((await probe(manifest, { root: project, confirm: true })).ok).toBe(false);
    expect(existsSync(marker)).toBe(false);
    await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
    expect(await probe(manifest, { root: project, confirm: true, deadlineMs: 20_000 })).toEqual({ ok: true, ready: ['web'] });
    expect(existsSync(marker)).toBe(true);
    await new Promise<void>((resolve, reject) => {
      listener.once('error', reject);
      listener.listen(port, '127.0.0.1', resolve);
    });
  } finally {
    if (listener.listening) await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  }
}, 30_000);
