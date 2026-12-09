import { needsOf, portLike } from '../../facts';
import type { Detector, PortSetting, Start } from '../../facts';
import { envReads, sources, withoutDefault } from '../scan';

const servers = /\b(?:fastapi|flask|django|aiohttp|starlette|uvicorn|gunicorn|sanic|tornado)\b/i;
const manifests = ['pyproject.toml', 'requirements.txt', 'setup.py', 'Pipfile'];

/** Python projects: dependency manifests, entry files that run a server, and `os.environ` reads. */
export const python: Detector = async (files) => {
  const found = files.paths.filter(
    (path) => manifests.includes(path) || /^requirements[\w.-]*\.txt$/.test(path),
  );
  const code = await sources(files, ['.py'], /(?:^|\/)(?:tests?|venv)\/|(?:^|\/)test_|_test\.py$/);
  if (found.length === 0 && code.length === 0) return {};
  const dependencies = (await Promise.all(found.map((path) => files.read(path)))).join('\n');
  const serves = servers.test(dependencies);
  const starts: Start[] = code
    .filter((file) => /^(?:main|app|manage|server)\.py$/.test(file.path))
    .filter(
      (file) => /__name__\s*==|\.run\(|runserver/.test(file.text) || file.path === 'manage.py',
    )
    .map((file) => ({
      via: file.path === 'manage.py' ? 'python manage.py runserver' : `python ${file.path}`,
      file: file.path,
    }));
  const reads = envReads(
    code.map((file) => file.text),
    /os\.(?:getenv\(|environ\.get\(|environ\[)\s*["'](\w+)["']\]?\s*(,)?/g,
  );
  const ports: PortSetting[] = code.flatMap((file) =>
    [...file.text.matchAll(/os\.(?:getenv|environ\.get)\(\s*["'](\w+)["']\s*,\s*["']?(\d+)/g)]
      .filter((match) => portLike(match[1] ?? ''))
      .map((match) => ({ name: match[1] ?? '', default: Number(match[2]), file: file.path })),
  );
  const library = found.includes('pyproject.toml') && !serves && starts.length === 0;
  return {
    found,
    starts,
    portSettings: ports,
    requiredEnv: withoutDefault(reads),
    needs: needsOf(dependencies.split('\n')),
    hints: serves
      ? [{ kind: 'service', evidence: 'depends on a Python web framework' }]
      : library
        ? [{ kind: 'library', evidence: 'pyproject.toml without a web framework or entry file' }]
        : [],
  };
};
