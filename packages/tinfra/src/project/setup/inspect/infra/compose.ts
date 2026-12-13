import { needsOf } from '../facts';
import type { Detector } from '../facts';

const composeFile = /(?:^|\/)(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml$/;

/**
 * Compose files, read line by line (no YAML parser): that one exists, which infrastructure its
 * images are, and what ties it to one machine. It is never imported as configuration.
 */
export const compose: Detector = async (files) => {
  const found = files.paths.filter((path) => composeFile.test(path));
  const starts = found.map((file) => ({ via: 'Compose', file }));
  const needs: string[] = [];
  const notes: string[] = [];
  for (const file of found) {
    const text = (await files.read(file)) ?? '';
    needs.push(...[...text.matchAll(/^\s*image:\s*["']?([^\s"'#]+)/gm)].map((m) => m[1] ?? ''));
    if (/^\s*network_mode:\s*["']?host/m.test(text)) notes.push(`${file}: uses host networking`);
    if (/^\s*container_name:/m.test(text)) notes.push(`${file}: fixes container names`);
  }
  return { found, starts, needs: needsOf(needs), notes };
};
