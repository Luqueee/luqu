import { describe, expect, it } from 'vitest';
import { ComposeError, validateTopology } from '../../../../src/sources/compose/topology';

describe('validateTopology', () => {
  it('reports all unsupported service and top-level keys', () => {
    try {
      validateTopology(
        [],
        {
          secrets: {},
          services: {
            api: { build: '.', privileged: true },
            db: { image: 'db', volumes: ['./data:/data'] },
          },
        },
        {},
      );
      throw new Error('expected failure');
    } catch (error) {
      expect(error).toBeInstanceOf(ComposeError);
      if (!(error instanceof ComposeError)) throw error;
      expect(error.diagnostics).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: 'secrets' }),
          expect.objectContaining({ service: 'api', key: 'build' }),
          expect.objectContaining({ service: 'api', key: 'image' }),
          expect.objectContaining({ service: 'api', key: 'privileged' }),
          expect.objectContaining({ service: 'db', key: 'volumes' }),
        ]),
      );
    }
  });

  it('normalizes container ports, dependencies, environment and hints', () => {
    const result = validateTopology(
      [],
      {
        services: {
          db: {
            image: 'db',
            ports: ['127.0.0.1:9000:5432', { target: 5433 }],
            environment: ['KEY', 'X=value'],
            depends_on: { cache: { condition: 'service_healthy' } },
            'x-tinfra': { schema: './schema.sql' },
          },
        },
      },
      { KEY: 'value' },
    );
    expect(result.services.db).toMatchObject({
      ports: [5432, 5433],
      environment: { KEY: 'value', X: 'value' },
      dependsOn: ['cache'],
      hints: { schema: './schema.sql' },
    });
  });
});
