import type {
  FrontendDiagnostic,
  FrontendEvidence,
  FrontendManager,
} from '../../../../sources/core';
import { needsOf, portLike } from '../facts';
import type { Detection, Detector, Start } from '../facts';
import { envReads, sources, withoutDefault } from './scan';

const serverPackages =
  /^(?:express|fastify|koa|hono|restify|@nestjs\/core|@hapi\/hapi|next|nuxt|@trpc\/server)$/;
const runScript = /^(?:start|dev|serve|server)(?::[\w.-]+)?$/;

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
  return {
    found: ['package.json'],
    hints: hints(manifest, deps, picked.length > 0),
    starts: picked.map(startOf),
    portSettings: ports,
    requiredEnv: withoutDefault(reads),
    needs: needsOf(deps),
    notes: tools(manifest),
  };
};

const locks: readonly (readonly [string, FrontendManager])[] = [
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
  ['pnpm-lock.yaml', 'pnpm'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['yarn.lock', 'yarn'],
];

function literalPort(body: string, matches: readonly RegExpMatchArray[]): number | undefined {
  const value = matches[0]?.[1] ?? '';
  const number = Number(value);
  return matches.length === 1 &&
    /^\d+$/.test(value) &&
    number >= 1 &&
    number <= 65535 &&
    /^(?:PORT=\d+\s+next\s+(?:dev|start)|vite|next\s+(?:dev|start)|react-router\s+dev)\b/.test(
      body.trim(),
    ) &&
    !/[;&|`$\n\r"'<>]/.test(body)
    ? number
    : undefined;
}

function scriptEvidence(name: string, body: string, diagnostics: FrontendDiagnostic[]) {
  const source = `package.json#scripts.${name}`;
  const portHints = [...body.matchAll(/(?:\bPORT\s*=|--port(?:=|\s+)|(?:^|\s)-p\s+)([^\s;&|]*)/gi)];
  if (portHints.length === 0 && !/(?:--port\b|(?:^|\s)-p(?:\s|$)|\bPORT\b)/i.test(body))
    return { name, source };
  const fixedPort = literalPort(body, portHints);
  if (fixedPort !== undefined) return { name, source, fixedPort };
  diagnostics.push({
    code: 'FRONTEND_SCRIPT_PORT_UNKNOWN',
    message: `The port used by script ${name} cannot be determined statically.`,
    source,
  });
  return { name, source };
}

function declaredManager(
  value: unknown,
  diagnostics: FrontendDiagnostic[],
): FrontendManager | undefined {
  if (value === undefined) return undefined;
  const declaration = typeof value === 'string' ? /^(npm|pnpm|bun|yarn)@[^\s]+$/.exec(value) : null;
  const name = declaration?.[1];
  if (name === 'npm' || name === 'pnpm' || name === 'bun' || name === 'yarn') return name;
  diagnostics.push({
    code: 'FRONTEND_MANAGER_UNKNOWN',
    message: 'Unsupported or invalid package-manager declaration.',
    source: 'package.json',
  });
  return undefined;
}

function managerEvidence(
  paths: readonly string[],
  manifest: Record<string, unknown>,
  hasManifest: boolean,
  diagnostics: FrontendDiagnostic[],
): FrontendEvidence['managers'] {
  const managers = locks
    .filter(([file]) => paths.includes(file))
    .map(([source, name]) => ({ name, source }));
  const name = declaredManager(manifest.packageManager, diagnostics);
  if (name) managers.unshift({ name, source: 'package.json' });
  if (new Set(managers.map((item) => item.name)).size > 1)
    diagnostics.push({
      code: 'FRONTEND_MANAGER_CONFLICT',
      message: 'Package-manager evidence conflicts.',
    });
  else if (managers.length === 0 && hasManifest && diagnostics.length === 0)
    diagnostics.push({
      code: 'FRONTEND_MANAGER_UNKNOWN',
      message: 'No package-manager declaration or lockfile found.',
    });
  return managers;
}

/** Reads only root manifest and lockfile facts; never chooses a manager or runs a script. */
export const frontend: Detector = async (files) => {
  const text = await files.read('package.json');
  const diagnostics: FrontendDiagnostic[] = [];
  let manifest: Record<string, unknown> = {};
  if (text !== undefined) {
    try {
      manifest = record(JSON.parse(text));
    } catch {
      diagnostics.push({
        code: 'FRONTEND_MANAGER_UNKNOWN',
        message: 'Cannot read package-manager declaration from invalid package.json.',
        source: 'package.json',
      });
    }
  }
  const managers = managerEvidence(files.paths, manifest, text !== undefined, diagnostics);
  const scriptsFound = scripts(manifest).map(({ name, body }) =>
    scriptEvidence(name, body, diagnostics),
  );
  const [{ resolveWebDiscovery }, { nextAppRouter, reactRouterFramework }] = await Promise.all([
    import('../../../../sources/core'),
    import('../../../../sources'),
  ]);
  const webDiscovery = await resolveWebDiscovery([nextAppRouter(), reactRouterFramework()], {
    cwd: '.',
    files,
    signal: new AbortController().signal,
    levelCap: 'N1',
  });
  diagnostics.push(...webDiscovery.diagnostics);
  return {
    ...(webDiscovery.level || webDiscovery.diagnostics.length ? { webDiscovery } : {}),
    frontend: { managers, scripts: scriptsFound, diagnostics },
  };
};
