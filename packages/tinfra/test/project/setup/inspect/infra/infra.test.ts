import { describe, expect, it } from 'vitest';
import { inspect } from '../../../../../src/project/setup/inspect';
import { project } from '../files/project';

describe('Dockerfile', () => {
  it('starts something, lists EXPOSE as a hint and flags a parent build context', async () => {
    const dir = await project({
      Dockerfile: 'FROM golang\nCOPY ../shared /shared\nEXPOSE 8080/tcp 9090\nCMD ["./server"]\n',
    });
    const facts = await inspect(dir);
    expect(facts.starts).toEqual([
      { via: 'Dockerfile', file: 'Dockerfile', exposes: [8080, 9090] },
    ]);
    expect(facts.notes).toEqual([
      'Dockerfile: COPY reaches outside its folder, so the build context is a parent directory',
    ]);
    expect(facts.untrusted).toEqual([{ file: 'Dockerfile', excerpt: '["./server"]' }]);
  });

  it('a Dockerfile without CMD or ENTRYPOINT is a base, not a start; EXPOSE is optional', async () => {
    const facts = await inspect(await project({ 'Dockerfile.base': 'FROM node\nRUN npm ci\n' }));
    expect(facts.starts).toEqual([]);
    expect(facts.notes).toEqual([
      'Dockerfile.base: no CMD or ENTRYPOINT, so it is a base or build stage',
    ]);
    const bare = await inspect(await project({ Dockerfile: 'FROM node\nCMD node x.js\n' }));
    expect(bare.starts).toEqual([{ via: 'Dockerfile', file: 'Dockerfile' }]);
  });
});

describe('Compose', () => {
  it('is a start, names the infrastructure of its images and flags what ties it to a machine', async () => {
    const facts = await inspect(
      await project({
        'compose.yaml':
          'services:\n  db:\n    image: mongo:7\n    container_name: db\n  q:\n    image: "rabbitmq:3"\n    network_mode: host\n',
      }),
    );
    expect(facts.starts).toEqual([{ via: 'Compose', file: 'compose.yaml' }]);
    expect(facts.needs).toEqual(['mongo', 'rabbitmq']);
    expect(facts.notes).toEqual([
      'compose.yaml: fixes container names',
      'compose.yaml: uses host networking',
    ]);
  });
});

describe('Makefile', () => {
  it('lists run-like targets, whether they build first and whether they fix the port', async () => {
    const facts = await inspect(
      await project({
        Makefile:
          'build:\n\tgo build -o bin/server ./cmd\n\nrun: build\n\tPORT=3340 ./bin/server\n\nlint:\n\techo lint\n\ndev:\n\tair\n',
      }),
    );
    expect(facts.starts).toEqual([
      { via: 'make dev', file: 'Makefile' },
      { via: 'make run', file: 'Makefile', buildsFirst: true, fixesPort: true },
    ]);
    expect(facts.portSettings).toEqual([{ name: 'PORT', default: 3340, file: 'Makefile' }]);
  });
});

describe('.env files', () => {
  it('gives names only; only a template gives a port default, and no value is returned', async () => {
    const facts = await inspect(
      await project({
        '.env': 'API_TOKEN=hunter2\nHTTP_PORT=9999\n',
        '.env.example': 'API_TOKEN=\nHTTP_PORT=8080\nexport DB_HOST=db\n',
      }),
    );
    expect(facts.configured).toEqual(['API_TOKEN', 'DB_HOST', 'HTTP_PORT']);
    expect(facts.requiredEnv).toEqual([]);
    expect(facts.portSettings).toEqual([
      { name: 'HTTP_PORT', default: 8080, file: '.env.example' },
    ]);
    expect(JSON.stringify(facts)).not.toMatch(/hunter2|9999/);
  });
});
