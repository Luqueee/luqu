import { expect, it } from 'vitest';
import { redis } from '../../../../src/infrastructure/resources';
import { start } from './start';

it('is open by default and answers PING', async () => {
  const { outputs, spec, exec } = await start(redis);
  expect(spec).toMatchObject({ image: 'redis:7', ports: [6379] });
  expect(spec?.command).toBeUndefined();
  expect(outputs?.url).toBe('redis://127.0.0.1:49300');
  expect(exec).toEqual(['redis-cli', '-h', '127.0.0.1', 'ping']);
});

it('requires the password in the server, the probe and the URL, encoded', async () => {
  const { outputs, spec, exec } = await start(redis, { password: 'p@ss/w' });
  expect(spec?.command).toEqual(['redis-server', '--requirepass', 'p@ss/w']);
  expect(exec).toEqual([
    'redis-cli',
    '-h',
    '127.0.0.1',
    '-a',
    'p@ss/w',
    '--no-auth-warning',
    'ping',
  ]);
  expect(new URL(outputs?.url ?? '').password).toBe('p%40ss%2Fw');
});
