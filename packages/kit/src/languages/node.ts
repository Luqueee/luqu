import { excerpt, needsOf, portLike } from '../facts';
import type { Detection, Detector, Start, Untrusted } from '../facts';
import { envReads, sources, withoutDefault } from './scan';

const serverPackages =
  /^(?:express|fastify|koa|hono|restify|@nestjs\/core|@hapi\/hapi|next|nuxt|@trpc\/server)$/;
const runScript = /^(?:start|dev|serve|server)(?::.+)?$/;

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function scripts(manifest: Record<string, unknown>) {
  return Object.entries(record(manifest.scripts)).flatMap(([name, body]) =>
    runScript.test(name) && typeof body === 'string' ? [{ name, body }] : [],
  );
}

function startOf(script: { name: string; body: string }): Start {
  const port = /(?:\bPORT=|--port[ =]|-p\s)(\d+)/.test(script.body);
  return {
    via: `npm run ${script.name}`,
    file: 'package.json',
    ...(/\b(?:build|tsc)\b[^&|]*(?:&&|;)/.test(script.body) ? { buildsFirst: true } : {}),
    ...(port ? { fixesPort: true } : {}),
  };
}

/** The command line tools `package.json` declares in `bin`, as a note: a tool is neither a service nor a library. */
function tools(manifest: Record<string, unknown>): string[] {
  const names =
    typeof manifest.bin === 'string'
      ? [typeof manifest.name === 'string' ? manifest.name : '']
      : Object.keys(record(manifest.bin));
  const safe = names.filter((name) => /^[\w@./-]{1,60}$/.test(name));
  return safe.length ? [`package.json declares a command line tool: ${safe.join(', ')}`] : [];
}

function hints(
  manifest: Record<string, unknown>,
  deps: string[],
  started: boolean,
): NonNullable<Detection['hints']> {
  const name = typeof manifest.name === 'string' ? manifest.name : '';
  const server = deps.find((dep) => serverPackages.test(dep));
  const exported = ['main', 'module', 'exports', 'types'].find((key) => key in manifest);
  if (/(?:^|[-/])(?:plugin|loader|preset)(?:$|[-.])/.test(name))
    return [{ kind: 'module', evidence: `package.json name "${name}" is a plugin` }];
  // A web framework alone does not make a service: plugins and helpers depend on one too.
  if (server && (!exported || started))
    return [{ kind: 'service', evidence: `depends on ${server}` }];
  if (exported)
    return [{ kind: 'library', evidence: `package.json "${exported}" and nothing that serves` }];
  return [];
}

/** `package.json`: start scripts, a server dependency or a library entry, and what the sources read from `process.env`. */
export const node: Detector = async (files) => {
  const text = await files.read('package.json');
  if (text === undefined) return {};
  let manifest: Record<string, unknown>;
  try {
    manifest = record(JSON.parse(text));
  } catch {
    return { found: ['package.json'], notes: ['package.json is not valid JSON'] };
  }
  const deps = [
    ...Object.keys(record(manifest.dependencies)),
    ...Object.keys(record(manifest.devDependencies)),
  ];
  const picked = scripts(manifest);
  const code = await sources(
    files,
    ['.ts', '.js', '.mjs', '.cjs'],
    /(?:^|\/)(?:test|tests|__tests__)\/|\.(?:test|spec)\./,
  );
  const reads = envReads(
    code.map((file) => file.text),
    /process\.env(?:\.|\[["'])(\w+)(?:["']\])?\s*(\?\?|\|\|)?/g,
  );
  const ports = code.flatMap((file) =>
    [...file.text.matchAll(/process\.env\.(\w+)\s*(?:\?\?|\|\|)\s*["']?(\d+)/g)]
      .filter((match) => portLike(match[1] ?? ''))
      .map((match) => ({ name: match[1] ?? '', default: Number(match[2]), file: file.path })),
  );
  const untrusted: Untrusted[] = picked.map((script) => ({
    file: 'package.json',
    excerpt: excerpt(`${script.name}: ${script.body}`),
  }));
  return {
    found: ['package.json'],
    hints: hints(manifest, deps, picked.length > 0),
    starts: picked.map(startOf),
    portSettings: ports,
    requiredEnv: withoutDefault(reads),
    needs: needsOf(deps),
    notes: tools(manifest),
    untrusted,
  };
};
