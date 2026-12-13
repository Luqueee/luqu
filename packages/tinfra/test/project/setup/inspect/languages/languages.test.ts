import { describe, expect, it } from 'vitest';
import { inspect } from '../../../../../src/project/setup/inspect';
import { project } from '../files/project';

const config = `package config

type Mongo struct {
	Host string \`env:"HOST,required"\`
	Port int    \`env:"PORT" envDefault:"27017"\`
}

type Config struct {
	BasePort int    \`env:"BASE_PORT" envDefault:"3340"\`
	Token    string \`env:"ADMIN_API_TOKEN,required"\`
	Mongo    Mongo  \`envPrefix:"DATABASE_MONGO_"\`
}
`;

describe('Go', () => {
  it('finds the programs, resolves nested env prefixes and reports port settings', async () => {
    const facts = await inspect(
      await project({
        'go.mod':
          'module example.com/billing\n\nrequire (\n\tgo.mongodb.org/mongo-driver v1.17.0\n)\n',
        'cmd/api/main.go': 'package main\n\nfunc main() { os.Getenv("LOG_LEVEL") }\n',
        'cmd/lib/x.go': 'package lib\n',
        'config/config.go': config,
      }),
    );
    expect(facts.starts).toEqual([{ via: 'go run ./cmd/api', file: 'cmd/api/main.go' }]);
    expect(facts.requiredEnv).toEqual(['ADMIN_API_TOKEN', 'DATABASE_MONGO_HOST', 'LOG_LEVEL']);
    expect(facts.portSettings).toEqual([
      { name: 'BASE_PORT', default: 3340, file: 'config/config.go' },
      { name: 'DATABASE_MONGO_PORT', default: 27017, file: 'config/config.go' },
    ]);
    expect(facts.needs).toEqual(['mongo']);
    expect(facts.classification.kind).toBe('service');
  });

  it('reports Go bind addresses without offering them as bare port settings', async () => {
    const facts = await inspect(
      await project({
        'go.mod': 'module example.com/sales\n',
        'main.go': `package main
func main() {
  cfg := struct {
    Web struct {
      APIHost string \`conf:"default:0.0.0.0:3000"\`
      DebugHost string \`conf:"default:[::1]:3010"\`
      URL string \`conf:"default:https://example.com:443"\`
    }
    DB struct {
      Host string \`conf:"default:database-service"\`
    }
  }{}
  const prefix = "SALES"
  conf.Parse(prefix, &cfg)
}
`,
      }),
    );
    expect(facts.notes).toEqual([
      'main.go: SALES_WEB_API_HOST expects host:port (default port 3000), not a bare port',
      'main.go: SALES_WEB_DEBUG_HOST expects host:port (default port 3010), not a bare port',
    ]);
    expect(facts.portSettings).toEqual([]);
  });

  it('a module without a main package is a library', async () => {
    const facts = await inspect(await project({ 'go.mod': 'module x\n', 'x.go': 'package x\n' }));
    expect(facts.classification).toEqual({
      kind: 'library',
      evidence: ['go.mod without a main package'],
    });
  });
});

describe('Node', () => {
  it('lists start scripts with their flags, env reads and a server dependency', async () => {
    const facts = await inspect(
      await project({
        'package.json': JSON.stringify({
          name: 'api',
          scripts: {
            start: 'tsc && node dist/server.js',
            dev: 'vite --port 5173',
            lint: 'eslint .',
          },
          dependencies: { express: '4', pg: '8' },
        }),
        'src/server.ts':
          'const port = process.env.PORT ?? 3000;\nconst url = process.env.DATABASE_URL;\nconst level = process.env.LOG_LEVEL || "info";\n',
      }),
    );
    expect(facts.starts).toEqual([
      { via: 'npm run dev', file: 'package.json', fixesPort: true },
      { via: 'npm run start', file: 'package.json', buildsFirst: true },
    ]);
    expect(facts.requiredEnv).toEqual(['DATABASE_URL']);
    expect(facts.portSettings).toEqual([{ name: 'PORT', default: 3000, file: 'src/server.ts' }]);
    expect(facts.needs).toEqual(['postgres']);
    expect(facts.classification.kind).toBe('service');
  });

  it('a package that exports code and has no start script is a library; a plugin is a module', async () => {
    const lib = await inspect(
      await project({ 'package.json': '{"name":"util","main":"index.js"}' }),
    );
    expect(lib.classification.kind).toBe('library');
    const plugin = await inspect(
      await project({ 'package.json': '{"name":"vite-plugin-x","main":"index.js"}' }),
    );
    expect(plugin.classification.kind).toBe('module');
  });

  it('a package with entry points is a library even when it has a watch script', async () => {
    const facts = await inspect(
      await project({
        'package.json': JSON.stringify({
          name: 'http-kit',
          main: 'dist/index.js',
          types: 'dist/index.d.ts',
          scripts: { dev: 'tsx watch src/index.ts', start: 'node dist/index.js' },
        }),
      }),
    );
    expect(facts.classification.kind).toBe('library');
    expect(facts.starts.map((start) => start.via)).toEqual(['npm run dev', 'npm run start']);
  });

  it('a helper that depends on a web framework but only exports code is a library', async () => {
    const facts = await inspect(
      await project({
        'package.json': '{"name":"fastify-kit","main":"index.js","dependencies":{"fastify":"5"}}',
      }),
    );
    expect(facts.classification.kind).toBe('library');
  });

  it('an entry-point package that ships a Dockerfile is still a service', async () => {
    const facts = await inspect(
      await project({
        'package.json': '{"name":"api","main":"index.js","scripts":{"start":"node ."}}',
        Dockerfile: 'FROM node\nCMD node .\n',
      }),
    );
    expect(facts.classification.kind).toBe('service');
  });

  it('reports a command line tool as a note and does not call it a service', async () => {
    const facts = await inspect(
      await project({
        'package.json':
          '{"name":"kena","bin":{"kena":"./kena.mjs"},"scripts":{"test":"node --test"}}',
      }),
    );
    expect(facts.notes).toEqual(['package.json declares a command line tool: kena']);
    expect(facts.classification.kind).toBe('unknown');
  });

  it('survives a package.json that is not JSON', async () => {
    const facts = await inspect(await project({ 'package.json': '{oops' }));
    expect(facts.notes).toEqual(['package.json is not valid JSON']);
  });
});

describe('Python and Rust', () => {
  it('Python: a web framework, an entry file and env reads with and without defaults', async () => {
    const facts = await inspect(
      await project({
        'requirements.txt': 'fastapi\nuvicorn\npsycopg2\n',
        'main.py':
          'import os\nport = int(os.getenv("APP_PORT", "8000"))\nurl = os.environ["DATABASE_URL"]\nif __name__ == "__main__": pass\n',
      }),
    );
    expect(facts.starts).toEqual([{ via: 'python main.py', file: 'main.py' }]);
    expect(facts.requiredEnv).toEqual(['DATABASE_URL']);
    expect(facts.portSettings).toEqual([{ name: 'APP_PORT', default: 8000, file: 'main.py' }]);
    expect(facts.needs).toEqual(['postgres']);
    expect(facts.classification.kind).toBe('service');
  });

  it('Rust: a binary builds first; a crate with only a lib is a library', async () => {
    const service = await inspect(
      await project({
        'Cargo.toml': '[package]\nname = "x"\n[dependencies]\naxum = "0.7"\n',
        'src/main.rs':
          'fn main() { let p = std::env::var("PORT").unwrap_or("8080".into()); let t = std::env::var("TOKEN"); }',
      }),
    );
    expect(service.starts).toEqual([{ via: 'cargo run', file: 'src/main.rs', buildsFirst: true }]);
    expect(service.requiredEnv).toEqual(['TOKEN']);
    expect(service.portSettings).toEqual([{ name: 'PORT', default: 8080, file: 'src/main.rs' }]);
    const lib = await inspect(
      await project({
        'Cargo.toml': '[package]\nname = "x"\n[dependencies]\ntonic = "0.12"\n',
        'src/lib.rs': '',
      }),
    );
    expect(lib.classification.kind).toBe('library');
  });
});
