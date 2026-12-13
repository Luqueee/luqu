import { expect } from 'vitest';
import { vitest } from 'tinfra/vitest';
import lq from './tinfra.config';

const test = lq.test(vitest);

test('returns the configured greeting', { needs: ['api'] }, async ({ api }) => {
  expect(await api.client.call('health')).toBe('hello from Tinfra');
});
