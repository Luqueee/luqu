import { expect, it } from 'vitest';
import { decodeWebContract } from '../../../../src/protocols/contracts/web/schema';

it('validates portable locators, provenance and opaque facts without accepting unknown fields', () => {
  const page = {
    id: 'home',
    path: '/',
    provenance: { kind: 'declared', source: 'manual' },
    elements: [
      {
        id: 'unknown',
        provenance: { kind: 'observed', source: 'browser' },
        opaque: 'no stable locator',
      },
    ],
  };
  expect(
    decodeWebContract({ version: 1, protocol: 'web', pages: [page] }).pages[0]?.elements[0],
  ).toMatchObject({ opaque: 'no stable locator' });
  expect(() =>
    decodeWebContract({
      version: 1,
      protocol: 'web',
      pages: [
        {
          ...page,
          elements: [
            { id: 'bad', provenance: page.provenance, locator: { by: 'css', selector: '.button' } },
          ],
        },
      ],
    }),
  ).toThrow();
  expect(() =>
    decodeWebContract({
      version: 1,
      protocol: 'web',
      pages: [{ ...page, provenance: { kind: 'invented', source: 'manual' } }],
    }),
  ).toThrow();
  expect(() =>
    decodeWebContract({ version: 1, protocol: 'web', pages: [page], extra: true }),
  ).toThrow();
});

it('validates route patterns and parameters without rejecting existing contracts', () => {
  const page = {
    id: 'user',
    path: '/users/42',
    provenance: { kind: 'declared', source: 'web.json' },
    elements: [],
    route: { pattern: '/users/:id', parameters: ['id'] },
  };
  const routeEvidence = [
    {
      subject: '/users/:id',
      route: { pattern: '/users/:id', parameters: ['id'] },
      provenance: { kind: 'static', source: 'app/users/[id]/page.tsx' },
    },
  ];
  const input = {
    version: 1,
    protocol: 'web',
    pages: [page],
    routeEvidence,
    routeAssociations: [
      { pageId: 'user', subject: '/users/:id', source: 'app/users/[id]/page.tsx' },
    ],
  };
  expect(decodeWebContract(input).routeEvidence).toEqual(routeEvidence);
  expect(() =>
    decodeWebContract({
      ...input,
      pages: [{ ...page, route: { pattern: '/users/:id', parameters: [] } }],
    }),
  ).toThrow();
  expect(() =>
    decodeWebContract({
      ...input,
      pages: [{ ...page, route: { pattern: '/:id/:id', parameters: ['id', 'id'] } }],
    }),
  ).toThrow();
  expect(() =>
    decodeWebContract({
      ...input,
      routeEvidence: [{ ...routeEvidence[0], provenance: { kind: 'declared', source: 'manual' } }],
    }),
  ).toThrow();
  expect(() =>
    decodeWebContract({
      ...input,
      pages: [{ ...page, route: { pattern: '/users/*', parameters: [] } }],
    }),
  ).toThrow();
});
