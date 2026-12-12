import { expect } from 'vitest';
import { vitest } from 'luqu/vitest';
import lq from './luqu.config';

const test = lq.test(vitest);

test('returns the configured greeting', { needs: ['api'] }, async ({ api }) => {
  expect(await api.client.call('health')).toBe('hello from Luqu');
});
