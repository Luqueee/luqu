import { needsOf, portLike } from '../../facts';
import type { Detector, PortSetting, Start } from '../../facts';
import { sources } from '../scan';
import { goAddressNotes, goEnv } from './env';

function mainDirectory(path: string): string | undefined {
  if (path === 'main.go') return '.';
  return /^cmd\/([\w.-]+)\/main\.go$/.exec(path)?.[1];
}

/** `go.mod`: the packages that are programs, the module's dependencies and the environment its configuration reads. */
export const go: Detector = async (files) => {
  const mod = await files.read('go.mod');
  if (mod === undefined) return {};
  const code = await sources(files, ['.go'], /_test\.go$/);
  const mains: Start[] = [];
  for (const path of files.paths) {
    const directory = mainDirectory(path);
    const text = code.find((file) => file.path === path)?.text ?? '';
    if (directory !== undefined && /^package main\b/m.test(text))
      mains.push({ via: directory === '.' ? 'go run .' : `go run ./cmd/${directory}`, file: path });
  }
  const names = goEnv(code);
  const ports: PortSetting[] = names
    .filter((item) => portLike(item.name))
    .map((item) => ({
      name: item.name,
      ...(item.default !== undefined && /^\d+$/.test(item.default)
        ? { default: Number(item.default) }
        : {}),
      file: item.file,
    }));
  const requires = [...mod.matchAll(/^\s*(?:require\s+)?([\w.\-/]+)\s+v[\d.]+/gm)].map(
    (m) => m[1] ?? '',
  );
  return {
    found: ['go.mod'],
    starts: mains,
    portSettings: ports,
    notes: code.flatMap(goAddressNotes),
    requiredEnv: names.filter((item) => item.default === undefined).map((item) => item.name),
    needs: needsOf(requires),
    hints: mains.length
      ? [{ kind: 'service', evidence: `package main in ${mains.map((m) => m.file).join(', ')}` }]
      : [{ kind: 'library', evidence: 'go.mod without a main package' }],
  };
};
