import { describe, expect, it } from 'vitest';
import { parseRoutePattern } from '../../../../src/sources/core/route';

describe('parseRoutePattern', () => {
  it('maps literals and parameters', () => {
    expect(parseRoutePattern('/')).toEqual({ params: [], template: '/' });
    expect(parseRoutePattern('/users/:id/posts/:post_id')).toEqual({
      params: ['id', 'post_id'],
      template: '/users/{id}/posts/{post_id}',
    });
    expect(parseRoutePattern('/users/:id/', { trailingSlash: true })).toEqual({
      params: ['id'],
      template: '/users/{id}/',
    });
  });
  it.each(['/x/', '/:id/:id', '/*', '/(x)', '/:x?', '/{}', '/x//y', 'relative', '', '/:1'])(
    'rejects %s',
    (path) => {
      expect(parseRoutePattern(path)).toBeUndefined();
    },
  );
});
