import { excerpt } from '../facts';
import type { Detection, Detector, PortSetting, Start, Untrusted } from '../facts';

const runTargets = new Set(['run', 'start', 'dev', 'serve', 'server', 'up']);

interface Target {
  readonly name: string;
  readonly prerequisites: string;
  readonly recipe: string;
}

function targets(text: string): Target[] {
  const found: Target[] = [];
  let current: { name: string; prerequisites: string; lines: string[] } | undefined;
  const close = () => {
    if (current) found.push({ ...current, recipe: current.lines.join('\n') });
  };
  for (const line of text.split('\n')) {
    const head = /^([A-Za-z0-9_.-]+)\s*:(?!=)\s*([^#]*)/.exec(line);
    if (head) {
      close();
      current = { name: head[1] ?? '', prerequisites: head[2] ?? '', lines: [] };
    } else if (current && line.startsWith('\t')) current.lines.push(line.trim());
  }
  close();
  return found;
}

function describe(file: string, target: Target): Detection {
  const port = /(?:\bPORT=|--port[ =]|-p\s)(\d+)/.exec(target.recipe)?.[1];
  const start: Start = {
    via: `make ${target.name}`,
    file,
    ...(/\bbuild\b|go build|cargo build/.test(`${target.prerequisites}\n${target.recipe}`)
      ? { buildsFirst: true }
      : {}),
    ...(port === undefined ? {} : { fixesPort: true }),
  };
  const setting: PortSetting[] =
    port === undefined ? [] : [{ name: 'PORT', default: Number(port), file }];
  const untrusted: Untrusted[] = [{ file, excerpt: excerpt(target.recipe.split('\n')[0] ?? '') }];
  return { starts: [start], portSettings: setting, untrusted };
}

/** A Makefile: its run-like targets, whether they build first or fix the port. */
export const make: Detector = async (files) => {
  const file = files.paths.find((path) => path === 'Makefile' || path === 'makefile');
  if (file === undefined) return {};
  const text = (await files.read(file)) ?? '';
  const parts = targets(text)
    .filter((target) => runTargets.has(target.name))
    .map((target) => describe(file, target));
  return {
    found: [file],
    starts: parts.flatMap((part) => part.starts ?? []),
    portSettings: parts.flatMap((part) => part.portSettings ?? []),
    untrusted: parts.flatMap((part) => part.untrusted ?? []),
    ...(/buildmode=plugin/.test(text)
      ? { hints: [{ kind: 'module' as const, evidence: `${file} builds a plugin` }] }
      : {}),
  };
};
