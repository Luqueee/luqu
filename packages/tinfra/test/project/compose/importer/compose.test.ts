import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { compose } from '../../../../src/project/generation/compose-adapter';

it('imports services without starting a stack', () => {
  const importer = compose({ services: { redis: { image: 'redis:7', ports: ['16379:6379'] } } });
  expect(importer.kind).toBe('tinfra.compose');
  expect(importer.topology.services.redis?.ports).toEqual([6379]);
  expect(importer.resources.redis?.provider.outputs).toEqual(['host', 'port', 'port6379']);
});
it('plans local infra output names without starting Compose services', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'tinfra-compose-plan-'));
  try {
    const first = join(cwd, 'compose.yaml');
    const second = join(cwd, 'override.yaml');
    const text = 'services:\n  redis:\n    image: redis:7\n';
    await writeFile(first, text);
    await writeFile(second, 'services:\n  cache:\n    image: redis:7\n');
    const context = {
      cwd,
      outputRoot: join(cwd, 'generated'),
      signal: new AbortController().signal,
    };
    const single = await compose(first, { cwd }).generator.plan(context);
    expect(single.outputs).toEqual(['generated/compose/infra.ts']);
    await expect(compose([first, second], { cwd }).generator.plan(context)).rejects.toThrow(
      'explicit name',
    );
    const named = await compose([first, second], { cwd, name: 'stack' }).generator.plan(context);
    expect(named.outputs).toEqual(['generated/stack/infra.ts']);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
